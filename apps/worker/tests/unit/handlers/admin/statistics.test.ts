import { describe, expect, it, type vi } from "vitest";
import * as H from "../../../../src/handlers/admin/statistics";
import {
	deleteJob,
	makeInitialPayload,
	readJob,
	type StatsJobKind,
	type StatsJobPayload,
	writeJob,
} from "../../../../src/lib/stats-job";
import { createAdminRequest, createMockDb, makeEnv } from "../../../helpers";

const NOW = 1_700_000_000_000;
const BASE = "/api/admin/statistics";

const S = {
	fCnt: "SELECT COUNT(*) as cnt FROM forums",
	fBatch: "FROM forums WHERE id >",
	fThr: "FROM threads WHERE forum_id IN",
	fPost: "FROM posts WHERE forum_id IN",
	tCnt: "SELECT COUNT(*) as cnt FROM threads",
	tCntForum: "SELECT COUNT(*) as cnt FROM threads WHERE forum_id",
	tBatch: "FROM threads WHERE id >",
	tBatchForum: "FROM threads WHERE forum_id = ? AND id >",
	tPost: "FROM posts WHERE thread_id IN",
	uCnt: "SELECT COUNT(*) as cnt FROM users WHERE status >= 0",
	uBatch: "FROM users WHERE status >= 0 AND id >",
	uThr: "FROM threads WHERE author_id IN",
	uPost: "FROM posts WHERE author_id IN",
	uDig: "FROM threads WHERE digest > 0 AND author_id IN",
	pCnt: "SELECT COUNT(*) as cnt FROM posts",
	pBatch: "FROM posts WHERE id >",
	pThr: "SELECT id, forum_id FROM threads WHERE id IN",
	win: "ROW_NUMBER() OVER",
} as const;

const JOBS = {
	forums: { path: "/recalc-forums", fn: H.recalcForums, cnt: S.fCnt },
	threads: { path: "/recalc-threads", fn: H.recalcThreads, cnt: S.tCnt },
	users: { path: "/recalc-users", fn: H.recalcUsers, cnt: S.uCnt },
	"post-forums": { path: "/recalc-post-forums", fn: H.recalcPostForumIds, cnt: S.pCnt },
} as const;

const EMPTY_U = { [S.uThr]: [], [S.uPost]: [], [S.uDig]: [] };
const post = (p: string, b?: unknown) => createAdminRequest("POST", `${BASE}${p}`, b);
const rawPost = (p: string, body: string) =>
	new Request(`https://api.example.com${BASE}${p}`, {
		method: "POST",
		headers: { "X-API-Key": "test-admin-api-key", "Content-Type": "application/json" },
		body,
	});
const okData = async (res: Response) => {
	expect(res.status).toBe(200);
	return ((await res.json()) as { data: StatsJobPayload }).data;
};
const errOf = async (res: Response) =>
	((await res.json()) as { error: { code: string; details?: Record<string, unknown> } }).error;
const tRow = (
	id: number,
	created_at = 1_700_000_000,
	author_name = "alice",
	author_id = 1,
	extra?: object,
) => ({
	id,
	created_at,
	author_name,
	author_id,
	...extra,
});
const lpRow = (
	thread_id: number,
	created_at = 1_700_000_500,
	author_name = "carol",
	author_id = 3,
	extra?: object,
) => ({
	thread_id,
	created_at,
	author_name,
	author_id,
	...extra,
});

type SeedOpts = Partial<StatsJobPayload> & { total?: number | null };

async function runTick(
	kind: StatsJobKind,
	opts: {
		first?: Record<string, unknown>;
		all?: Record<string, unknown[]>;
		seed?: SeedOpts | null;
		body?: unknown;
		beforeTick?: (env: ReturnType<typeof makeEnv>) => Promise<void> | void;
	} = {},
) {
	const mock = createMockDb({ firstResults: opts.first, allResults: opts.all });
	const env = makeEnv({ DB: mock.db });
	if (opts.seed) {
		const { total = 100, ...rest } = opts.seed;
		await writeJob(env, { ...makeInitialPayload({ kind, total, now: NOW }), ...rest });
	} else {
		await deleteJob(env, kind);
	}
	if (opts.beforeTick) await opts.beforeTick(env);
	const res = await JOBS[kind].fn(post(JOBS[kind].path, opts.body), env);
	return { res, env, ...mock };
}

describe("admin statistics handlers", () => {
	describe("shared recalc job controls", () => {
		it.each([
			["forums", "invalid json", undefined],
			["threads", "invalid json", undefined],
			["threads", "[1,2,3]", "INVALID_BODY"],
			["users", "not-json", "INVALID_BODY"],
			["post-forums", "not-json", "INVALID_BODY"],
		] as const)("rejects invalid body on %s (%s)", async (kind, rawBody, code) => {
			const env = makeEnv({ DB: createMockDb().db });
			await deleteJob(env, kind);
			const res = await JOBS[kind].fn(rawPost(JOBS[kind].path, rawBody), env);
			expect(res.status).toBe(400);
			if (code) expect((await errOf(res)).code).toBe(code);
		});

		it.each([
			["threads", 7777],
			["users", 4242],
			["post-forums", 8888],
		] as const)("reset:true reopens done %s job", async (kind, total) => {
			const { res } = await runTick(kind, {
				first: { [JOBS[kind].cnt]: { cnt: total } },
				seed: { status: "done", processed: 100, finishedAt: 1_700_000_999_000 },
				body: { reset: true },
			});
			expect(await okData(res)).toMatchObject({ status: "running", cursor: 0, total });
		});
	});

	describe("recalcForums (job-mode)", () => {
		it("initialize returns StatsJobPayload (not legacy {updated} shape) and handles empty table", async () => {
			const { res, batchCalls } = await runTick("forums", { first: { [S.fCnt]: { cnt: 12 } } });
			const data = await okData(res);
			expect(data).toMatchObject({
				v: 1,
				kind: "forums",
				status: "running",
				cursor: 0,
				processed: 0,
				updated: 0,
				total: 12,
				params: {},
				leaseUntil: null,
			});
			expect(Object.keys(data)).toEqual(
				expect.arrayContaining(["cursor", "processed", "batchSize"]),
			);
			expect(batchCalls).toHaveLength(0);

			const empty = await runTick("forums", { first: { [S.fCnt]: { cnt: 0 } } });
			expect(await okData(empty.res)).toMatchObject({ status: "running", total: 0, processed: 0 });
		});

		it("advance processes one batch with scoped IN aggregates and exact UPDATE bind order", async () => {
			const { res, batchCalls, calls } = await runTick("forums", {
				all: {
					[S.fBatch]: [{ id: 1 }, { id: 2 }],
					[S.fThr]: [
						{ forum_id: 1, cnt: 10 },
						{ forum_id: 2, cnt: 5 },
					],
					[S.fPost]: [
						{ forum_id: 1, cnt: 100 },
						{ forum_id: 2, cnt: 50 },
					],
					[S.win]: [
						{
							forum_id: 1,
							id: 42,
							subject: "Latest",
							last_post_at: 1_711_544_400,
							last_poster: "bob",
							last_poster_id: 20,
						},
					],
				},
				seed: { total: 10, batchSize: 2 },
			});
			expect(await okData(res)).toMatchObject({
				status: "running",
				cursor: 2,
				processed: 2,
				updated: 2,
				lastBatchUpdated: 2,
				total: 10,
				leaseUntil: null,
			});
			expect(batchCalls.length).toBeGreaterThan(0);
			expect(
				calls.some(
					(c) =>
						/FROM (threads|posts) GROUP BY forum_id/.test(c.sql) && !c.sql.includes("forum_id IN"),
				),
			).toBe(false);
			expect(
				calls.some((c) => c.sql.includes("ROW_NUMBER()") && c.sql.includes("WHERE forum_id IN")),
			).toBe(true);
			const upd = (id: number) =>
				calls.find((c) => c.sql.includes("UPDATE forums SET") && c.params.at(-1) === id);
			expect(upd(1)?.params).toEqual([10, 100, 42, 1_711_544_400, "bob", 20, "Latest", 1]);
			expect(upd(2)?.params).toEqual([5, 50, 0, 0, "", 0, "", 2]);
		});

		it("empty and short final batches transition to done, renormalize total, and stay idempotent", async () => {
			const { res, env } = await runTick("forums", {
				all: { [S.fBatch]: [] },
				seed: { total: 999, cursor: 7, processed: 7, updated: 7 },
			});
			const d1 = await okData(res);
			expect(d1).toMatchObject({ status: "done", processed: 7, total: 7, leaseUntil: null });
			expect(d1.finishedAt).not.toBeNull();
			expect(await okData(await H.recalcForums(post("/recalc-forums"), env))).toMatchObject({
				status: "done",
				finishedAt: d1.finishedAt,
			});

			const short = await runTick("forums", {
				all: {
					[S.fBatch]: [{ id: 9 }],
					[S.fThr]: [{ forum_id: 9, cnt: 3 }],
					[S.fPost]: [{ forum_id: 9, cnt: 30 }],
					[S.win]: [],
				},
				seed: { total: 50, cursor: 8, processed: 8, updated: 8 },
			});
			expect(await okData(short.res)).toMatchObject({
				status: "done",
				processed: 9,
				total: 9,
				updated: 9,
				lastBatchUpdated: 1,
			});
		});

		it.each([
			["empty finalize", 0, [], 0],
			["updated finalize", 1, [{ id: 1 }], 1],
		])("%s does not write retired forum:summary:gen", async (_l, cnt, rows, updated) => {
			const { env } = await runTick("forums", {
				first: { [S.fCnt]: { cnt } },
				all: {
					[S.fBatch]: rows,
					[S.fThr]: rows.map((r) => ({ forum_id: r.id, cnt: 0 })),
					[S.fPost]: rows.map((r) => ({ forum_id: r.id, cnt: 0 })),
					[S.win]: [],
				},
			});
			const genBefore = await env.KV.get("forum:summary:gen");
			expect(await okData(await H.recalcForums(post("/recalc-forums"), env))).toMatchObject({
				status: "done",
				updated,
			});
			expect(await env.KV.get("forum:summary:gen")).toBe(genBefore);
		});
	});

	describe("recalcThreads (job-mode)", () => {
		it("initialize counts total, captures valid forumId, and coerces invalid forumId to null", async () => {
			const r1 = await runTick("threads", { first: { [S.tCnt]: { cnt: 2500 } } });
			expect(await okData(r1.res)).toMatchObject({
				status: "running",
				cursor: 0,
				processed: 0,
				total: 2500,
				params: { forumId: null },
				leaseUntil: null,
			});
			expect(r1.batchCalls).toHaveLength(0);

			const r2 = await runTick("threads", {
				first: { [S.tCntForum]: { cnt: 150 } },
				body: { forumId: 7 },
			});
			expect(await okData(r2.res)).toMatchObject({ total: 150, params: { forumId: 7 } });

			for (const forumId of [0, -5, 1.5, "7", null, true]) {
				const bad = await runTick("threads", {
					first: { [S.tCnt]: { cnt: 99 } },
					body: { forumId },
				});
				expect((await okData(bad.res)).params).toEqual({ forumId: null });
			}
		});

		it("propagates posts.anonymous onto threads.anonymous_last_poster", async () => {
			const { res, calls } = await runTick("threads", {
				all: {
					[S.tBatch]: [tRow(10, 1_700_000_000, "alice", 1, { anonymous_author: 0 })],
					[S.tPost]: [{ thread_id: 10, cnt: 3 }],
					[S.win]: [lpRow(10, 1_700_000_500, "carol", 3, { anonymous: 1 })],
				},
				seed: { total: 100, batchSize: 5 },
			});
			await okData(res);
			expect(calls.find((c) => c.sql.includes("UPDATE threads SET replies"))?.params).toEqual([
				3,
				1_700_000_500,
				"carol",
				3,
				1,
				10,
			]);
		});

		it("advance processes one batch with window-scoped SQL and no global self-join", async () => {
			const { res, batchCalls, calls } = await runTick("threads", {
				all: {
					[S.tBatch]: [tRow(10), tRow(11, 1_700_000_100, "bob", 2)],
					[S.tPost]: [
						{ thread_id: 10, cnt: 5 },
						{ thread_id: 11, cnt: 2 },
					],
					[S.win]: [lpRow(10)],
				},
				seed: { total: 10_000, batchSize: 2 },
			});
			expect(await okData(res)).toMatchObject({
				status: "running",
				cursor: 11,
				processed: 2,
				updated: 2,
				lastBatchUpdated: 2,
				leaseUntil: null,
			});
			expect(batchCalls.length).toBeGreaterThan(0);
			expect(
				calls.some(
					(c) =>
						c.sql.includes("FROM posts p1") &&
						c.sql.includes("INNER JOIN") &&
						!c.sql.includes("thread_id IN"),
				),
			).toBe(false);
			expect(
				calls.some((c) => c.sql.includes("ROW_NUMBER()") && c.sql.includes("WHERE thread_id IN")),
			).toBe(true);
		});

		it("advance forumId-scoped batch falls back to thread author when no posts match", async () => {
			const { res, calls } = await runTick("threads", {
				all: { [S.tBatchForum]: [tRow(100, 1_700_000_001)], [S.tPost]: [], [S.win]: [] },
				seed: { total: 1, batchSize: 5, params: { forumId: 7 } },
				body: { forumId: 7 },
			});
			expect(await okData(res)).toMatchObject({ status: "done", cursor: 100 });
			expect(calls.some((c) => c.sql.includes(S.tBatchForum) && c.params[0] === 7)).toBe(true);
			expect(calls.find((c) => c.sql.includes("UPDATE threads SET replies"))?.params).toEqual([
				0,
				1_700_000_001,
				"alice",
				1,
				0,
				100,
			]);
		});

		const oneRow = [tRow(500)];
		it.each([
			[
				"empty overestimate (updated=0, idempotent)",
				[],
				{ total: 5000, cursor: 50_000, processed: 4999 },
				4999,
				0,
				true,
			],
			[
				"empty underestimate",
				[],
				{ total: 100, cursor: 9999, processed: 250, updated: 250 },
				250,
				250,
				false,
			],
			[
				"short final underestimate",
				oneRow,
				{ total: 50, cursor: 400, processed: 99, updated: 99 },
				100,
				100,
				false,
			],
			[
				"empty C.1 overestimate",
				[],
				{ total: 10_000, cursor: 9999, processed: 11, updated: 11 },
				11,
				11,
				false,
			],
			[
				"short final C.1 overestimate",
				oneRow,
				{ total: 10_000, cursor: 400, processed: 99, updated: 99 },
				100,
				100,
				false,
			],
		])(
			"done transition normalizes total on %s",
			async (_l, rows, seed, exp, expUpd, idempotent) => {
				const { res, env } = await runTick("threads", {
					all: { [S.tBatch]: rows, [S.tPost]: [], [S.win]: [] },
					seed,
				});
				const data = await okData(res);
				expect(data).toMatchObject({
					status: "done",
					processed: exp,
					total: exp,
					updated: expUpd,
					leaseUntil: null,
				});
				expect(data.finishedAt).not.toBeNull();
				expect(data.processed).toBeLessThanOrEqual(data.total ?? 0);
				if (idempotent) {
					expect(await okData(await H.recalcThreads(post("/recalc-threads"), env))).toMatchObject({
						status: "done",
						finishedAt: data.finishedAt,
					});
				}
			},
		);

		it("refuses reset:true on running job (409), concurrent lease (409), and surfaces advance throw (500)", async () => {
			const r1 = await runTick("threads", { seed: { total: 1000 }, body: { reset: true } });
			expect(r1.res.status).toBe(409);
			expect((await errOf(r1.res)).code).toBe("RUNNING_JOB_EXISTS");
			expect(await readJob(r1.env, "threads")).toMatchObject({ status: "running", cursor: 0 });

			const now = Date.now();
			const r2 = await runTick("threads", {
				seed: { total: 1000, startedAt: now, lastTickAt: now, leaseUntil: now + 30_000 },
			});
			expect(r2.res.status).toBe(409);
			expect((await errOf(r2.res)).code).toBe("CONCURRENT_TICK");

			const r3 = await runTick("threads", {
				seed: { total: 1000 },
				beforeTick: (env) => {
					const real = env.DB.prepare;
					env.DB.prepare = ((sql: string) => {
						if (sql.includes(S.tBatch)) throw new Error("D1 timeout");
						return real.call(env.DB, sql);
					}) as typeof env.DB.prepare;
				},
			});
			expect(r3.res.status).toBe(500);
			expect(await errOf(r3.res)).toMatchObject({
				code: "RECALC_FAILED",
				details: { error: "D1 timeout", payload: { status: "failed" } },
			});
			expect(await readJob(r3.env, "threads")).toMatchObject({
				status: "failed",
				error: "D1 timeout",
			});
		});

		it("chunks IN-list batches at IN_CHUNK (91 ids → 90 + 1)", async () => {
			const { res, calls } = await runTick("threads", {
				all: {
					[S.tBatch]: Array.from({ length: 91 }, (_, i) => tRow(i + 1)),
					[S.tPost]: [],
					[S.win]: [],
				},
				seed: { total: 1000, batchSize: 91 },
			});
			await okData(res);
			expect(calls.filter((c) => c.sql.includes(S.tPost)).map((c) => c.params.length)).toEqual([
				90, 1,
			]);
			expect(
				calls.filter((c) => c.sql.includes("ROW_NUMBER()") && c.sql.includes("WHERE thread_id IN")),
			).toHaveLength(2);
		});
	});

	describe("recalcUsers", () => {
		it("initialize counts active users (status>=0) and handles null COUNT fallback", async () => {
			const { res, calls } = await runTick("users", { first: { [S.uCnt]: { cnt: 1234 } } });
			expect(await okData(res)).toMatchObject({
				kind: "users",
				status: "running",
				total: 1234,
				cursor: 0,
				processed: 0,
				leaseUntil: null,
			});
			expect(calls.some((c) => /id > .*ORDER BY id LIMIT|author_id IN/i.test(c.sql))).toBe(false);
			expect(await okData((await runTick("users")).res)).toMatchObject({
				total: 0,
				status: "running",
			});
		});

		it("advance runs IN-list aggregates and batched UPDATE", async () => {
			const { res, calls, batchCalls } = await runTick("users", {
				all: {
					[S.uBatch]: [{ id: 10 }, { id: 11 }],
					[S.uThr]: [
						{ author_id: 10, cnt: 7 },
						{ author_id: 11, cnt: 2 },
					],
					[S.uPost]: [
						{ author_id: 10, cnt: 50 },
						{ author_id: 11, cnt: 12 },
					],
					[S.uDig]: [{ author_id: 10, cnt: 3 }],
				},
				seed: { total: 10_000, batchSize: 2 },
			});
			expect(await okData(res)).toMatchObject({
				status: "running",
				cursor: 11,
				processed: 2,
				updated: 2,
				lastBatchUpdated: 2,
			});
			expect(
				calls.some((c) => /FROM (threads|posts) GROUP BY author_id\s*$/i.test(c.sql.trim())),
			).toBe(false);
			expect(calls.some((c) => /author_id IN \(\?,?\?/i.test(c.sql))).toBe(true);
			expect(batchCalls.length).toBeGreaterThan(0);
		});

		it.each([
			["empty underestimate", [], { total: 50, cursor: 9999, processed: 75, updated: 75 }, 75],
			[
				"short final overestimate",
				[{ id: 10 }],
				{ total: 1000, cursor: 9, processed: 10, updated: 10 },
				11,
			],
			[
				"short final total=null",
				[{ id: 10 }],
				{ total: null, cursor: 9, processed: 3, updated: 3 },
				4,
			],
			["empty total=null", [], { total: null, cursor: 100, processed: 17, updated: 17 }, 17],
		])("done transition normalizes total on %s", async (_l, rows, seed, exp) => {
			const { res } = await runTick("users", { all: { [S.uBatch]: rows, ...EMPTY_U }, seed });
			const data = await okData(res);
			expect(data).toMatchObject({ status: "done", processed: exp, total: exp, updated: exp });
			expect(data.finishedAt).not.toBeNull();
		});

		it.each([
			["v1 key", (k: string) => k.startsWith("user:mini:v3:") && !k.startsWith("user:mini:v2:")],
			["v2 keys", (k: string) => k.startsWith("user:mini:v2:") || k.startsWith("user:public:v3:")],
		])("KV invalidate %s failure is best-effort and committed batch advances", async (_l, fail) => {
			const { res, env } = await runTick("users", {
				all: { [S.uBatch]: [{ id: 10 }], ...EMPTY_U },
				seed: { total: 100, batchSize: 10 },
				beforeTick: (e) => {
					(e.KV.delete as ReturnType<typeof vi.fn>).mockImplementation(async (k: string) => {
						if (typeof k === "string" && fail(k)) throw new Error("KV DELETE 503");
					});
				},
			});
			expect(await okData(res)).toMatchObject({ status: "done", processed: 1 });
			expect(await readJob(env, "users")).toMatchObject({ status: "done", cursor: 10 });
		});

		it("chunks KV invalidation (>50 ids) and IN-list queries (91 users → 6 calls)", async () => {
			const r75 = await runTick("users", {
				all: { [S.uBatch]: Array.from({ length: 75 }, (_, i) => ({ id: 1000 + i })), ...EMPTY_U },
				seed: { total: 75, batchSize: 75 },
			});
			expect((await okData(r75.res)).processed).toBe(75);
			expect(
				(r75.env.KV.delete as ReturnType<typeof vi.fn>).mock.calls.length,
			).toBeGreaterThanOrEqual(75);

			const r91 = await runTick("users", {
				all: { [S.uBatch]: Array.from({ length: 91 }, (_, i) => ({ id: 1 + i })), ...EMPTY_U },
				seed: { total: 1000, batchSize: 91 },
			});
			await okData(r91.res);
			expect(r91.calls.filter((c) => /author_id IN \(/.test(c.sql))).toHaveLength(6);
		});
	});

	describe("recalcPostForumIds (job-mode)", () => {
		it("initialize counts posts and returns running snapshot", async () => {
			const { res, batchCalls } = await runTick("post-forums", {
				first: { [S.pCnt]: { cnt: 12_345 } },
			});
			expect(await okData(res)).toMatchObject({
				kind: "post-forums",
				status: "running",
				total: 12_345,
				cursor: 0,
				processed: 0,
				updated: 0,
				leaseUntil: null,
			});
			expect(batchCalls).toHaveLength(0);
		});

		it("advance updates only mismatched posts and skips orphaned posts", async () => {
			const { res, batchCalls, calls } = await runTick("post-forums", {
				all: {
					[S.pBatch]: [
						{ id: 100, thread_id: 1, forum_id: 5 },
						{ id: 101, thread_id: 1, forum_id: 5 },
						{ id: 102, thread_id: 2, forum_id: 9 },
					],
					[S.pThr]: [
						{ id: 1, forum_id: 7 },
						{ id: 2, forum_id: 9 },
					],
				},
				seed: { total: 100, batchSize: 3 },
			});
			expect(await okData(res)).toMatchObject({
				status: "running",
				cursor: 102,
				processed: 3,
				updated: 2,
				lastBatchUpdated: 2,
			});
			expect(batchCalls).toHaveLength(1);
			expect(batchCalls[0]).toHaveLength(2);
			expect(
				calls.some((c) => c.sql.includes("JOIN threads") && c.sql.includes("forum_id !=")),
			).toBe(false);
			expect(
				calls.some(
					(c) => c.sql.includes("FROM threads WHERE id IN") && c.sql.includes("id, forum_id"),
				),
			).toBe(true);

			const orph = await runTick("post-forums", {
				all: { [S.pBatch]: [{ id: 200, thread_id: 999, forum_id: 5 }], [S.pThr]: [] },
				seed: { total: 100, batchSize: 10 },
			});
			expect(await okData(orph.res)).toMatchObject({
				status: "done",
				processed: 1,
				updated: 0,
				lastBatchUpdated: 0,
			});
			expect(orph.batchCalls).toHaveLength(0);
		});

		it.each([
			[
				"empty overestimate",
				[],
				[],
				{ total: 5000, cursor: 999, processed: 17, updated: 2 },
				{ processed: 17, total: 17, updated: 2, lastBatchUpdated: 0 },
			],
			[
				"short final overestimate",
				[{ id: 500, thread_id: 1, forum_id: 7 }],
				[{ id: 1, forum_id: 7 }],
				{ total: 10_000, cursor: 400, processed: 99, updated: 0, batchSize: 10 },
				{ processed: 100, total: 100 },
			],
		])("done transition normalizes total on %s", async (_l, posts, threads, seed, expected) => {
			const { res } = await runTick("post-forums", {
				all: { [S.pBatch]: posts, [S.pThr]: threads },
				seed,
			});
			expect(await okData(res)).toMatchObject({ status: "done", ...expected });
		});

		it.each([
			["no mismatches", { id: 1, thread_id: 1, forum_id: 7 }, 0],
			["one repaired mismatch", { id: 2, thread_id: 1, forum_id: 5 }, 1],
		])("finalize (%s) never writes retired forum:summary:gen", async (_l, postRow, updated) => {
			const { env } = await runTick("post-forums", {
				all: { [S.pBatch]: [postRow], [S.pThr]: [{ id: 1, forum_id: 7 }] },
				seed: { total: 1, batchSize: 10 },
			});
			expect(await readJob(env, "post-forums")).toMatchObject({ status: "done", updated });
			const writes = (env.KV.put as ReturnType<typeof vi.fn>).mock.calls.filter(
				(c) => typeof c[0] === "string" && c[0].includes("forum:summary:gen"),
			);
			expect(writes).toHaveLength(0);
		});

		it("chunks IN-list lookups at IN_CHUNK (91 distinct threads → 90 + 1)", async () => {
			const { res, calls } = await runTick("post-forums", {
				all: {
					[S.pBatch]: Array.from({ length: 91 }, (_, i) => ({
						id: 1000 + i,
						thread_id: 1 + i,
						forum_id: 7,
					})),
					[S.pThr]: Array.from({ length: 91 }, (_, i) => ({ id: 1 + i, forum_id: 7 })),
				},
				seed: { total: 1000, batchSize: 91 },
			});
			await okData(res);
			expect(
				calls.filter((c) => /FROM threads WHERE id IN \(/.test(c.sql)).map((c) => c.params.length),
			).toEqual([90, 1]);
		});
	});

	describe("getStatsJob", () => {
		it.each(["/job/bogus", "/job/"])("returns 400 INVALID_KIND for %s", async (p) => {
			const res = await H.getStatsJob(
				createAdminRequest("GET", `${BASE}${p}`),
				makeEnv({ DB: createMockDb({}).db }),
			);
			expect(res.status).toBe(400);
			expect((await errOf(res)).code).toBe("INVALID_KIND");
		});

		it("returns null when no job exists and stored payload for every supported kind", async () => {
			const env = makeEnv({ DB: createMockDb({}).db });
			expect(
				await okData(await H.getStatsJob(createAdminRequest("GET", `${BASE}/job/threads`), env)),
			).toBeNull();
			for (const kind of ["forums", "threads", "users", "post-forums"] as const) {
				await writeJob(env, makeInitialPayload({ kind, total: 7, params: {} }));
				expect(
					await okData(await H.getStatsJob(createAdminRequest("GET", `${BASE}/job/${kind}`), env)),
				).toMatchObject({
					kind,
					total: 7,
					status: "running",
				});
				await deleteJob(env, kind);
			}
		});
	});
});
