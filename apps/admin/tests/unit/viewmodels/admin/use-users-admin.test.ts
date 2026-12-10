import { describe, expect, it, vi } from "vitest";
import {
	buildUserSearchParams,
	formatPurgeBatchSummary,
	parseUsersResponse,
	runPurgeBatchSerial,
} from "@/viewmodels/admin/use-users-admin";

type Filters = Parameters<typeof buildUserSearchParams>[2];

const FILTER_KEYS: (keyof Filters)[] = [
	"search",
	"status",
	"role",
	"regIp",
	"lastIp",
	"regDateMin",
	"regDateMax",
	"lastLoginMin",
	"lastLoginMax",
	"threadsMin",
	"threadsMax",
	"postsMin",
	"postsMax",
	"creditsMin",
	"creditsMax",
];

const EMPTY_FILTERS = Object.fromEntries(FILTER_KEYS.map((k) => [k, ""])) as Filters;
const makeFilters = (overrides: Partial<Filters> = {}): Filters => ({
	...EMPTY_FILTERS,
	...overrides,
});

describe("use-users-admin helpers", () => {
	describe("buildUserSearchParams", () => {
		type ParamCase = [string, number, number, Partial<Filters>, Record<string, string>, string[]?];

		it.each<ParamCase>([
			[
				"page/limit with empty filters",
				2,
				10,
				{},
				{ page: "2", limit: "10" },
				["username", "regIp", "lastIp"],
			],
			[
				"username, status, role, and IPs",
				1,
				20,
				{ search: "john", status: "-1", role: "1", regIp: "1.2.3.4", lastIp: "5.6.7.8" },
				{ username: "john", status: "-1", role: "1", regIp: "1.2.3.4", lastIp: "5.6.7.8" },
			],
			["UID: search -> id", 1, 20, { search: " UID:123 " }, { id: "123" }, ["username"]],
			[
				"email search -> email",
				1,
				20,
				{ search: " User@example.com " },
				{ email: "User@example.com" },
				["username"],
			],
			[
				"malformed daterange omitted",
				1,
				20,
				{ regDateMin: "not-a-date", regDateMax: "" },
				{},
				["regDateMin", "regDateMax"],
			],
			[
				"numeric ranges keep 0 and omit blank",
				1,
				20,
				{
					threadsMin: "5",
					threadsMax: "100",
					postsMin: "10",
					postsMax: " ",
					creditsMin: "0",
					creditsMax: "999",
				},
				{ threadsMin: "5", threadsMax: "100", postsMin: "10", creditsMin: "0", creditsMax: "999" },
				["postsMax"],
			],
			["non-numeric string omitted", 1, 20, { threadsMin: "abc" }, {}, ["threadsMin"]],
			[
				"composes basic + advanced",
				3,
				50,
				{ search: "alice", status: "0", threadsMin: "1", creditsMax: "500" },
				{
					page: "3",
					limit: "50",
					username: "alice",
					status: "0",
					threadsMin: "1",
					creditsMax: "500",
				},
			],
		])("%s", (_name, page, limit, filters, present, absent = []) => {
			const params = buildUserSearchParams(page, limit, makeFilters(filters));
			for (const [k, v] of Object.entries(present)) expect(params.get(k)).toBe(v);
			for (const k of absent) expect(params.has(k)).toBe(false);
		});

		it("converts daterange to inclusive unix-seconds bounds and supports single-sided bounds", () => {
			const both = buildUserSearchParams(
				1,
				20,
				makeFilters({ regDateMin: "2026-05-07", regDateMax: "2026-05-07" }),
			);
			const min = Number(both.get("regDateMin"));
			const max = Number(both.get("regDateMax"));
			expect(Number.isFinite(min) && Number.isFinite(max)).toBe(true);
			expect(max - min).toBe(86399);

			const oneSide = buildUserSearchParams(1, 20, makeFilters({ lastLoginMin: "2026-01-01" }));
			expect(oneSide.has("lastLoginMin")).toBe(true);
			expect(oneSide.has("lastLoginMax")).toBe(false);
		});
	});

	describe("parseUsersResponse", () => {
		it.each([
			[
				"complete",
				{ data: [{ id: 1 }], meta: { page: 2, pages: 5, total: 100, limit: 20 } },
				1,
				1,
				{ page: 2, pages: 5, total: 100, limit: 20 },
			],
			["missing meta", {}, 3, 0, { page: 3, pages: 0, total: 0, limit: 100 }],
			[
				"partial meta",
				{ data: [], meta: { page: 1 } },
				1,
				0,
				{ page: 1, pages: 0, total: 0, limit: 100 },
			],
		])("%s", (_name, json, fallbackPage, len, pagination) => {
			const result = parseUsersResponse(json as any, fallbackPage);
			expect(result.data).toHaveLength(len);
			expect(result.pagination).toEqual(pagination);
		});
	});

	describe("runPurgeBatchSerial", () => {
		it("processes ids in order and handles empty lists without calling purgeFn", async () => {
			const emptyFn = vi.fn();
			expect(await runPurgeBatchSerial([], emptyFn)).toEqual({ succeeded: [], failed: [] });
			expect(emptyFn).not.toHaveBeenCalled();

			const calls: number[] = [];
			const outcome = await runPurgeBatchSerial([1, 2, 3], async (id) => {
				calls.push(id);
			});
			expect(calls).toEqual([1, 2, 3]);
			expect(outcome).toEqual({ succeeded: [1, 2, 3], failed: [] });
		});

		it("runs strictly serial with max concurrency 1", async () => {
			let inFlight = 0;
			let maxInFlight = 0;
			await runPurgeBatchSerial([1, 2, 3, 4], async () => {
				inFlight += 1;
				maxInFlight = Math.max(maxInFlight, inFlight);
				await new Promise((r) => setTimeout(r, 5));
				inFlight -= 1;
			});
			expect(maxInFlight).toBe(1);
		});

		it("captures Error and non-Error per-id failures without stopping remaining ids", async () => {
			const outcome = await runPurgeBatchSerial([1, 2, 3, 4, 7], async (id) => {
				if (id === 1) throw new Error("first failed");
				if (id === 2) throw new Error("boom");
				if (id === 4) throw new Error("staff guard");
				if (id === 7) throw "raw string";
			});
			expect(outcome).toEqual({
				succeeded: [3],
				failed: [
					{ id: 1, error: "first failed" },
					{ id: 2, error: "boom" },
					{ id: 4, error: "staff guard" },
					{ id: 7, error: "彻底清除失败" },
				],
			});
		});
	});

	describe("formatPurgeBatchSummary", () => {
		type SummaryCase = [
			string,
			Parameters<typeof formatPurgeBatchSummary>[0],
			{ exact?: string | null; contains?: string[]; notContains?: string[] },
		];

		it.each<SummaryCase>([
			["empty -> null", { succeeded: [], failed: [] }, { exact: null }],
			[
				"success-only",
				{ succeeded: [1, 2, 3], failed: [] },
				{ exact: "批量清除完成：成功 3，失败 0" },
			],
			[
				"mixed includes failure reasons",
				{
					succeeded: [1, 2],
					failed: [
						{ id: 5, error: "staff guard" },
						{ id: 6, error: "already purged" },
					],
				},
				{ contains: ["成功 2", "失败 2", "#5: staff guard", "#6: already purged"] },
			],
			[
				"caps details at 3 failures",
				{ succeeded: [], failed: [1, 2, 3, 4, 5].map((id) => ({ id, error: `e${id}` })) },
				{ contains: ["#1: e1", "#3: e3", "等 5 项"], notContains: ["#4: e4"] },
			],
		])("%s", (_name, outcome, check) => {
			const text = formatPurgeBatchSummary(outcome);
			if (check.exact !== undefined) expect(text).toBe(check.exact);
			for (const s of check.contains ?? []) expect(text).toContain(s);
			for (const s of check.notContains ?? []) expect(text).not.toContain(s);
		});
	});
});
