import { describe, expect, it } from "vitest";
import {
	ANALYTICS_RANGES,
	ANALYTICS_TREND_METRICS,
	METRIC_LABELS,
	parseCheckinTrend,
	parseForumDist,
	parseLoginAttemptList,
	parseOverview,
	parseTodayLoginsKpi,
	parseTrend,
	RANGE_LABELS,
} from "@/viewmodels/admin/analytics";

const overview = (now = 0, newUsers = 0, newThreads = 0, newPosts = 0, checkins = 0) => ({
	now,
	today: { newUsers, newThreads, newPosts, checkins },
});

const ZERO_KPI = {
	now: 0,
	dayStart: 0,
	totalAttempts: 0,
	successAttempts: 0,
	failedAttempts: 0,
	uniqueUsers: 0,
	uniqueIps: 0,
	loginAttempts: 0,
	registerAttempts: 0,
};

describe("analytics viewmodel", () => {
	it("exposes supported ranges, trend metrics, and non-empty labels", () => {
		expect(ANALYTICS_RANGES).toEqual(["7d", "30d", "90d"]);
		expect(ANALYTICS_TREND_METRICS).toEqual(["users", "threads", "posts", "checkins"]);
		for (const m of ANALYTICS_TREND_METRICS) expect(METRIC_LABELS[m]).toBeTruthy();
		for (const r of ANALYTICS_RANGES) expect(RANGE_LABELS[r]).toBeTruthy();
	});

	it.each([
		[
			"complete payload",
			overview(1_700_000_000, 5, 7, 23, 12),
			overview(1_700_000_000, 5, 7, 23, 12),
		],
		["partial today fields", { now: 1, today: { newUsers: 5 } }, overview(1, 5, 0, 0, 0)],
		["null", null, overview()],
		["undefined", undefined, overview()],
		[
			"non-finite/string values",
			{
				now: Number.NaN,
				today: {
					newUsers: "5",
					newThreads: Number.POSITIVE_INFINITY,
					newPosts: null,
					checkins: undefined,
				},
			},
			overview(),
		],
	])("parseOverview: %s", (_name, input, expected) => {
		expect(parseOverview(input)).toEqual(expected);
	});

	const trendPts = [
		{ date: "2026-05-01", count: 3 },
		{ date: "2026-05-02", count: 7 },
	];

	it.each([
		[
			"complete",
			{ metric: "threads", range: "30d", series: trendPts },
			"users",
			"7d",
			"threads",
			"30d",
			trendPts,
		],
		[
			"unknown metric/range",
			{ metric: "bogus", range: "999d", series: [] },
			"posts",
			"90d",
			"posts",
			"90d",
			[],
		],
		["missing series", { metric: "users", range: "7d" }, "users", "7d", "users", "7d", []],
		[
			"non-array series",
			{ metric: "users", range: "7d", series: "nope" },
			"users",
			"7d",
			"users",
			"7d",
			[],
		],
		[
			"partial point fields",
			{ metric: "users", range: "7d", series: [{}, { date: "2026-05-03" }, { count: 9 }] },
			"users",
			"7d",
			"users",
			"7d",
			[
				{ date: "", count: 0 },
				{ date: "2026-05-03", count: 0 },
				{ date: "", count: 9 },
			],
		],
		["null", null, "users", "7d", "users", "7d", []],
		["undefined", undefined, "checkins", "90d", "checkins", "90d", []],
	] as const)("parseTrend: %s", (_name, raw, dm, dr, metric, range, series) => {
		expect(parseTrend(raw, dm, dr)).toEqual({ metric, range, series });
	});

	const forumRows = [
		{ forumId: 1, forumName: "灌水", posts: 42 },
		{ forumId: 2, forumName: "技术", posts: 17 },
	];

	it.each([
		["complete", { range: "30d", rows: forumRows }, "7d", "30d", forumRows],
		["unknown range", { range: "bogus", rows: [] }, "30d", "30d", []],
		["missing rows", { range: "7d" }, "7d", "7d", []],
		["non-array rows", { range: "7d", rows: "nope" }, "7d", "7d", []],
		[
			"partial row fields",
			{ range: "7d", rows: [{}, { forumName: "X" }, { forumId: 3, posts: 5 }] },
			"7d",
			"7d",
			[
				{ forumId: 0, forumName: "", posts: 0 },
				{ forumId: 0, forumName: "X", posts: 0 },
				{ forumId: 3, forumName: "", posts: 5 },
			],
		],
		["null", null, "7d", "7d", []],
		["undefined", undefined, "90d", "90d", []],
	] as const)("parseForumDist: %s", (_name, raw, dr, range, rows) => {
		expect(parseForumDist(raw, dr)).toEqual({ range, rows });
	});

	const checkinPts = [
		{ date: "2026-05-01", count: 10 },
		{ date: "2026-05-02", count: 15 },
	];

	it.each([
		["complete", { range: "7d", series: checkinPts }, "30d", "7d", checkinPts],
		["unknown range", { range: "bogus" }, "90d", "90d", []],
		["missing series", { range: "7d" }, "7d", "7d", []],
		["non-array series", { range: "7d", series: 42 }, "7d", "7d", []],
		["null", null, "7d", "7d", []],
		["undefined", undefined, "30d", "30d", []],
	] as const)("parseCheckinTrend: %s", (_name, raw, dr, range, series) => {
		expect(parseCheckinTrend(raw, dr)).toEqual({ range, series });
	});

	const fullKpi = {
		now: 1_700_000_000,
		dayStart: 1_699_900_000,
		totalAttempts: 42,
		successAttempts: 30,
		failedAttempts: 12,
		uniqueUsers: 25,
		uniqueIps: 18,
		loginAttempts: 35,
		registerAttempts: 7,
	};

	it.each([
		["complete", fullKpi, fullKpi],
		["empty", {}, ZERO_KPI],
		["null", null, ZERO_KPI],
		["undefined", undefined, ZERO_KPI],
		[
			"non-finite/string",
			{ now: Number.NaN, totalAttempts: Number.POSITIVE_INFINITY, successAttempts: "30" },
			ZERO_KPI,
		],
	])("parseTodayLoginsKpi: %s", (_name, raw, expected) => {
		expect(parseTodayLoginsKpi(raw)).toEqual(expected);
	});

	describe("parseLoginAttemptList", () => {
		it("parses complete payload with masked rows", () => {
			const rows = [
				{
					id: 100,
					userId: 7,
					username: "alice",
					ok: 1,
					kind: "login",
					errorCode: "",
					ip: "1.2.3.4",
					userAgent: "Mozilla/5.0",
					botClass: "human",
					createdAt: 1000,
				},
				{
					id: 99,
					userId: null,
					username: "bob",
					ok: 0,
					kind: "login",
					errorCode: "INVALID_CREDENTIALS",
					ip: "2001:db8:abcd:1234::5",
					userAgent: "curl/7.0",
					botClass: "ua-bot",
					createdAt: 999,
				},
			];
			expect(parseLoginAttemptList({ page: 1, limit: 20, total: 2, rows })).toEqual({
				page: 1,
				limit: 20,
				total: 2,
				rows,
			});
		});

		it.each([
			["empty", {}],
			["non-array rows", { rows: "nope" }],
			["null", null],
			["undefined", undefined],
		])("falls back to safe defaults on %s", (_name, raw) => {
			expect(parseLoginAttemptList(raw)).toEqual({ page: 1, limit: 20, total: 0, rows: [] });
		});

		it("coerces ok to 0/1 and non-finite userId to null", () => {
			const result = parseLoginAttemptList({
				rows: [
					{ id: 1, ok: 99, userId: Number.NaN },
					{ id: 2, ok: 1, userId: "5" },
					{ id: 3, ok: "yes" },
				],
			});
			expect(result.rows.map((r) => [r.ok, r.userId])).toEqual([
				[0, null],
				[1, null],
				[0, null],
			]);
		});
	});
});
