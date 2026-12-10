import { describe, expect, it } from "vitest";
import * as postRating from "../../../src/handlers/post-rating";
import { createJwtForRole, createMockDb, makeEnv } from "../../helpers";
import {
	expectEmailNotVerifiedResponse,
	makeUnverifiedEnv,
	unverifiedUserJwt,
} from "../helpers/email-gate";

type Row = Record<string, unknown>;

const BASE_POST: Row = {
	post_id: 5,
	thread_id: 7,
	author_id: 20,
	author_name: "bob",
	invisible: 0,
	thread_subject: "Hello world",
	sticky: 0,
	forum_id: 1,
	forum_status: 1,
	forum_visibility: "public",
};

const BASE_RATE: Row = { dimension: "coins", score: 1, reason: "", notifyAuthor: false };
const BASE_RATING: Row = {
	id: 50,
	post_id: 5,
	rater_id: 30,
	dimension: 2,
	score: 4,
	revoked_at: 0,
	author_id: 20,
};
const BASE_AGG: Row = { total: 1, credits_count: 0, credits_sum: 0, coins_count: 1, coins_sum: 5 };
const LIST_AGG: Row = { total: 2, credits_count: 1, credits_sum: 5, coins_count: 1, coins_sum: 3 };
const LIST_ROWS: Row[] = [
	{
		id: 11,
		post_id: 5,
		thread_id: 7,
		rater_id: 30,
		rater_name: "carol",
		dimension: 2,
		score: 3,
		reason: "ok",
		created_at: 1_700_000_100,
		revoked_at: 0,
	},
	{
		id: 10,
		post_id: 5,
		thread_id: 7,
		rater_id: 31,
		rater_name: "dave",
		dimension: 1,
		score: 5,
		reason: "great",
		created_at: 1_700_000_000,
		revoked_at: 0,
	},
];

const postRow = (over?: Row) => ({ ...BASE_POST, ...over });
const ratingRow = (over?: Row) => ({ ...BASE_RATING, ...over });
const errCode = async (res: Response) =>
	((await res.json()) as { error: { code: string } }).error.code;

function patchBatch(
	db: D1Database,
	batchCalls: unknown[][],
	firstMeta: { changes: number; last_row_id: number },
	restChanges: number,
	batchThrows?: Error | null,
) {
	(db as { batch: typeof db.batch }).batch = (async (stmts: unknown[]) => {
		if (batchThrows) throw batchThrows;
		batchCalls.push(stmts);
		return stmts.map((_, i) => ({
			success: true,
			results: [],
			meta: i === 0 ? firstMeta : { changes: restChanges, last_row_id: 0 },
		}));
	}) as typeof db.batch;
}

function buildCreateEnv(
	opts: {
		role?: number;
		userId?: number;
		postRow?: Row | null;
		aggregate?: Row | null;
		insertRatingMeta?: { changes: number; last_row_id: number };
		batchThrows?: Error | null;
	} = {},
) {
	const userId = opts.userId ?? 10;
	const { db, calls, batchCalls } = createMockDb({
		firstResults: {
			"SELECT role, status, email_verified_at": {
				role: opts.role ?? 0,
				status: 0,
				email_verified_at: 1_700_000_000,
			},
			"FROM posts p": "postRow" in opts ? opts.postRow : BASE_POST,
			"SELECT username FROM users WHERE id = ?": { username: `alice_${userId}` },
			"COUNT(*) AS total": opts.aggregate ?? BASE_AGG,
		},
		allResults: { "SELECT id, find, replacement, action FROM censor_words": [] },
	});
	const meta = opts.insertRatingMeta ?? { changes: 1, last_row_id: 99 };
	patchBatch(db, batchCalls, meta, meta.changes, opts.batchThrows);
	return { env: makeEnv({ DB: db }), calls, batchCalls };
}

function buildListEnv(opts: { postRow?: Row | null; viewerRole?: number | null } = {}) {
	const firstResults: Record<string, unknown> = {
		"FROM posts p": "postRow" in opts ? opts.postRow : BASE_POST,
		"COUNT(*) AS total": LIST_AGG,
	};
	if (opts.viewerRole != null) {
		firstResults["SELECT role, status FROM users"] = { role: opts.viewerRole, status: 0 };
	}
	const { db, calls } = createMockDb({
		firstResults,
		allResults: {
			"WHERE post_id = ? AND revoked_at = 0": LIST_ROWS,
			"GROUP BY post_id": [{ post_id: 5, ...LIST_AGG }],
		},
	});
	return { env: makeEnv({ DB: db }), calls };
}

function buildRevokeEnv(
	opts: { role?: number; ratingRow?: Row | null; updateMeta?: { changes: number } } = {},
) {
	const { db, calls, batchCalls } = createMockDb({
		firstResults: {
			"SELECT role, status, email_verified_at": {
				role: opts.role ?? 1,
				status: 0,
				email_verified_at: 1_700_000_000,
			},
			"FROM post_ratings r": "ratingRow" in opts ? opts.ratingRow : BASE_RATING,
		},
	});
	patchBatch(db, batchCalls, { changes: opts.updateMeta?.changes ?? 1, last_row_id: 0 }, 1);
	return { env: makeEnv({ DB: db }), calls, batchCalls };
}

function rateReq(postId: number, token?: string, body: Row | string = {}): Request {
	const headers: Record<string, string> = { "Content-Type": "application/json" };
	if (token) headers.Authorization = `Bearer ${token}`;
	return new Request(`https://api.example.com/api/v1/posts/${postId}/rate`, {
		method: "POST",
		headers,
		body: typeof body === "string" ? body : JSON.stringify({ ...BASE_RATE, ...body }),
	});
}

function listReq(postId: number, token?: string): Request {
	return new Request(`https://api.example.com/api/v1/posts/${postId}/ratings`, {
		method: "GET",
		headers: token ? { Authorization: `Bearer ${token}` } : {},
	});
}

function revokeReq(postId: number, ratingId: number, token?: string): Request {
	return new Request(`https://api.example.com/api/v1/posts/${postId}/ratings/${ratingId}/revoke`, {
		method: "POST",
		headers: token ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } : {},
	});
}

describe("post-rating create handler", () => {
	it("requires authentication and verified email (§5.4)", async () => {
		expect((await postRating.create(rateReq(5), makeEnv())).status).toBe(401);
		const { env, userId } = makeUnverifiedEnv();
		await expectEmailNotVerifiedResponse(
			await postRating.create(rateReq(5, await unverifiedUserJwt(userId)), env),
		);
	});

	it.each<[string, Row | string, number, string?]>([
		["invalid JSON body", "not json", 400],
		["invalid dimension", { dimension: "stars" }, 400],
		["non-integer score", { score: 1.5 }, 400],
		["score > 100", { score: 101 }, 400, "RATING_SCORE_OUT_OF_RANGE"],
		["score = 0", { score: 0 }, 400],
		["reason > 40 chars", { reason: "x".repeat(41) }, 400, "RATING_REASON_TOO_LONG"],
	])("rejects %s", async (_name, body, status, code) => {
		const res = await postRating.create(
			rateReq(5, await createJwtForRole(0, 10), body),
			buildCreateEnv().env,
		);
		expect(res.status).toBe(status);
		if (code) expect(await errCode(res)).toBe(code);
	});

	it("rejects User rating credits and allows Mod rating credits", async () => {
		const denied = await postRating.create(
			rateReq(5, await createJwtForRole(0, 10), { dimension: "credits", score: 10 }),
			buildCreateEnv({ role: 0 }).env,
		);
		expect(denied.status).toBe(403);
		expect(await errCode(denied)).toBe("RATING_PERMISSION_DENIED");

		const mod = buildCreateEnv({ role: 3 });
		const allowed = await postRating.create(
			rateReq(5, await createJwtForRole(3, 10), {
				dimension: "credits",
				score: 20,
				reason: "good",
			}),
			mod.env,
		);
		expect(allowed.status).toBe(201);
		expect(mod.batchCalls).toHaveLength(1);
		expect((mod.batchCalls[0] as unknown[]).length).toBe(2);
	});

	it.each<[string, Row | null, number, number, string?]>([
		["missing post", null, 10, 404],
		["invisible post", { invisible: -1 }, 10, 403, "RATING_INVALID_POST"],
		["anonymous author_id=0", { author_id: 0, author_name: "" }, 10, 403, "RATING_INVALID_POST"],
		[
			"anonymous=1 (mig 0047)",
			{ author_id: 340271, author_name: "小牧童", anonymous: 1 },
			10,
			403,
			"RATING_INVALID_POST",
		],
		["self-rate", { author_id: 20, author_name: "alice" }, 20, 403, "RATING_SELF"],
		["inactive forum", { forum_status: 0 }, 10, 404],
		["staff-only forum for user", { forum_visibility: "staff" }, 10, 403],
	])("rejects %s", async (_name, postOver, userId, status, code) => {
		const { env } = buildCreateEnv({ userId, postRow: postOver ? postRow(postOver) : null });
		const res = await postRating.create(rateReq(5, await createJwtForRole(0, userId)), env);
		expect(res.status).toBe(status);
		if (code) expect(await errCode(res)).toBe(code);
	});

	it.each<[string, Parameters<typeof buildCreateEnv>[0], Row, number, string]>([
		[
			"quota exhausted",
			{ insertRatingMeta: { changes: 0, last_row_id: 0 } },
			{ score: 50 },
			429,
			"RATING_DAILY_LIMIT",
		],
		[
			"duplicate rating",
			{ batchThrows: new Error("D1_ERROR: UNIQUE constraint failed: post_ratings") },
			{ score: 1 },
			409,
			"RATING_DUPLICATE",
		],
	])("returns %s", async (_name, envOpts, body, status, code) => {
		const res = await postRating.create(
			rateReq(5, await createJwtForRole(0, 10), body),
			buildCreateEnv(envOpts).env,
		);
		expect(res.status).toBe(status);
		expect(await errCode(res)).toBe(code);
	});

	it("writes 2 statements without PM and 3 with canonical permalink PM when notifyAuthor=true", async () => {
		const token = await createJwtForRole(0, 10);
		const quiet = buildCreateEnv();
		expect(
			(
				await postRating.create(
					rateReq(5, token, { reason: "thanks", notifyAuthor: false }),
					quiet.env,
				)
			).status,
		).toBe(201);
		expect((quiet.batchCalls[0] as unknown[]).length).toBe(2);

		const noisy = buildCreateEnv();
		expect(
			(
				await postRating.create(
					rateReq(5, token, { score: 3, reason: "good post", notifyAuthor: true }),
					noisy.env,
				)
			).status,
		).toBe(201);
		expect((noisy.batchCalls[0] as unknown[]).length).toBe(3);

		const pmBody = noisy.calls.find((c) => c.sql.includes("INSERT INTO messages"))
			?.params[5] as string;
		expect(pmBody).toContain("/threads/7#post-5");
		expect(pmBody).not.toMatch(/\/thread\/\d/);
	});

	it("sanitizes BBCode/HTML in reason and returns aggregate alongside created rating", async () => {
		const { env, calls } = buildCreateEnv({
			aggregate: { total: 3, credits_count: 1, credits_sum: 20, coins_count: 2, coins_sum: 8 },
		});
		const res = await postRating.create(
			rateReq(5, await createJwtForRole(0, 10), {
				score: 2,
				reason: "[b]rude[/b] <script>x</script> ok",
				notifyAuthor: true,
			}),
			env,
		);
		expect(res.status).toBe(201);
		const payload = (await res.json()) as {
			data: { rating: { id: number; dimension: string }; aggregate: { total: number } };
		};
		expect(payload.data.rating).toMatchObject({ id: 99, dimension: "coins" });
		expect(payload.data.aggregate.total).toBe(3);

		const reasonParam = calls.find((c) => c.sql.includes("INSERT INTO post_ratings"))
			?.params[6] as string;
		expect(reasonParam).not.toContain("[b]");
		expect(reasonParam).not.toContain("</script>");
		expect(reasonParam).toContain("rude");
		expect(reasonParam).toContain("ok");
	});

	it.each<[string, number, string, number, number, number]>([
		["coins per-day cap for User", 0, "coins", 4, 2, 5200],
		["credits per-day cap for Mod", 3, "credits", 30, 1, 100],
	])("binds rolling-24h %s", async (_name, role, dimension, score, dimEnum, cap) => {
		const { env, calls } = buildCreateEnv({ role });
		const res = await postRating.create(
			rateReq(5, await createJwtForRole(role, 10), { dimension, score }),
			env,
		);
		expect(res.status).toBe(201);
		const p = calls.find((c) => c.sql.includes("INSERT INTO post_ratings"))?.params ?? [];
		expect([p[4], p[5], p[9], p[11], p[12]]).toEqual([dimEnum, score, dimEnum, score, cap]);
	});
});

describe("post-rating listByPost handler", () => {
	it.each<[string, Row | null, number, string?]>([
		["missing post", null, 404, "POST_NOT_FOUND"],
		["invisible post", { invisible: 1 }, 404],
		["anonymous author_id=0", { author_id: 0, author_name: "Anonymous" }, 404],
		["anonymous=1 (mig 0047)", { author_id: 340271, author_name: "小牧童", anonymous: 1 }, 404],
		["hidden thread (sticky=-1)", { sticky: -1 }, 404],
		[
			"moderated thread (sticky=-2) for anon",
			{ sticky: -2, thread_author_id: 20, forum_moderator_ids: "50" },
			404,
		],
		["inactive forum", { forum_status: 0 }, 404],
		["staff-only forum for anon", { forum_visibility: "staff" }, 403],
	])("rejects %s", async (_name, postOver, status, code) => {
		const { env } = buildListEnv({ postRow: postOver ? postRow(postOver) : null });
		const res = await postRating.listByPost(listReq(5), env);
		expect(res.status).toBe(status);
		if (code) expect(await errCode(res)).toBe(code);
	});

	it("allows thread author on sticky=-2 and anon on STICKY_GLOBAL in staff forum (555588)", async () => {
		const modThread = buildListEnv({
			postRow: postRow({ sticky: -2, thread_author_id: 20, forum_moderator_ids: "50" }),
			viewerRole: 0,
		});
		expect(
			(await postRating.listByPost(listReq(5, await createJwtForRole(0, 20)), modThread.env))
				.status,
		).toBe(200);

		const globalThread = buildListEnv({
			postRow: postRow({ thread_subject: "Announcement", sticky: 2, forum_visibility: "staff" }),
		});
		const res = await postRating.listByPost(listReq(5), globalThread.env);
		expect(res.status).toBe(200);
		expect((await res.json()).data).toMatchObject({ postId: 5, threadId: 7 });
	});

	it("returns aggregate, mapped active items (revoked_at=0), and canRevoke=false for anon", async () => {
		const { env, calls } = buildListEnv();
		const res = await postRating.listByPost(listReq(5), env);
		expect(res.status).toBe(200);
		const body = (await res.json()) as {
			data: {
				postId: number;
				threadId: number;
				aggregate: { total: number; credits: { sum: number }; coins: { sum: number } };
				items: Array<{ id: number; dimension: string; canRevoke: boolean }>;
			};
		};
		expect(body.data).toMatchObject({
			postId: 5,
			threadId: 7,
			aggregate: { total: 2, credits: { sum: 5 }, coins: { sum: 3 } },
		});
		expect(body.data.items).toHaveLength(2);
		expect(body.data.items.every((r) => !r.canRevoke)).toBe(true);
		const byId = new Map(body.data.items.map((i) => [i.id, i]));
		expect(byId.get(11)?.dimension).toBe("coins");
		expect(byId.get(10)?.dimension).toBe("credits");
		expect(
			calls.find((c) => c.sql.includes("FROM post_ratings") && c.sql.includes("WHERE post_id = ?"))
				?.sql,
		).toContain("revoked_at = 0");
	});

	it.each<[string, number, number, boolean]>([
		["Mod (role=3)", 3, 100, false],
		["SuperMod (role=2)", 2, 101, true],
		["Admin (role=1)", 1, 102, true],
	])("sets canRevoke=%s for %s", async (_name, role, userId, expected) => {
		const res = await postRating.listByPost(
			listReq(5, await createJwtForRole(role, userId)),
			buildListEnv({ viewerRole: role }).env,
		);
		expect(res.status).toBe(200);
		const body = (await res.json()) as { data: { items: Array<{ canRevoke: boolean }> } };
		expect(body.data.items.every((r) => r.canRevoke === expected)).toBe(true);
	});
});

describe("post-rating revoke handler", () => {
	it("requires authentication and verified email (§5.4)", async () => {
		expect((await postRating.revoke(revokeReq(5, 50), makeEnv())).status).toBe(401);
		const { env, userId } = makeUnverifiedEnv();
		await expectEmailNotVerifiedResponse(
			await postRating.revoke(revokeReq(5, 50, await unverifiedUserJwt(userId)), env),
		);
	});

	it.each<[string, Parameters<typeof buildRevokeEnv>[0], number, number, string?]>([
		["User role", { role: 0 }, 0, 403, "FORBIDDEN_MOD_ONLY"],
		["Mod role", { role: 3 }, 3, 403, "FORBIDDEN_MOD_ONLY"],
		["missing rating", { ratingRow: null }, 1, 404],
		["already revoked", { ratingRow: ratingRow({ revoked_at: 1_700_000_999 }) }, 1, 404],
		["soft-revoke race", { updateMeta: { changes: 0 } }, 1, 404],
	])("rejects %s", async (_name, envOpts, role, status, code) => {
		const res = await postRating.revoke(
			revokeReq(5, 50, await createJwtForRole(role, 99)),
			buildRevokeEnv(envOpts).env,
		);
		expect(res.status).toBe(status);
		if (code) expect(await errCode(res)).toBe(code);
	});

	it("returns 204 and refunds author coins or credits with race-guarded SQL", async () => {
		const token = await createJwtForRole(1, 99);
		const coins = buildRevokeEnv();
		expect((await postRating.revoke(revokeReq(5, 50, token), coins.env)).status).toBe(204);
		expect(coins.batchCalls).toHaveLength(1);
		expect((coins.batchCalls[0] as unknown[]).length).toBe(2);
		const refundCoins = coins.calls.find(
			(c) => c.sql.includes("UPDATE users") && c.sql.includes("coins"),
		);
		expect(refundCoins?.sql).toContain("changes() > 0");
		expect(refundCoins?.sql).toContain("EXISTS");
		expect(refundCoins?.sql).toContain("revoked_at = ?");
		expect([
			refundCoins?.params[0],
			refundCoins?.params[1],
			refundCoins?.params[2],
			refundCoins?.params[4],
		]).toEqual([4, 20, 50, 99]);

		const credits = buildRevokeEnv({ ratingRow: ratingRow({ dimension: 1, score: 10 }) });
		expect((await postRating.revoke(revokeReq(5, 50, token), credits.env)).status).toBe(204);
		expect(
			credits.calls.find((c) => c.sql.includes("UPDATE users") && c.sql.includes("credits"))
				?.params[0],
		).toBe(10);
	});
});

describe("loadAggregatesForPosts", () => {
	it("short-circuits on [] and groups active aggregates by post_id", async () => {
		const empty = createMockDb();
		expect((await postRating.loadAggregatesForPosts(makeEnv({ DB: empty.db }), [])).size).toBe(0);
		expect(empty.calls).toHaveLength(0);

		const { db, calls } = createMockDb({
			allResults: {
				"GROUP BY post_id": [
					{ post_id: 5, total: 2, credits_count: 1, credits_sum: 5, coins_count: 1, coins_sum: 3 },
					{ post_id: 6, total: 1, credits_count: 0, credits_sum: 0, coins_count: 1, coins_sum: 4 },
				],
			},
		});
		const map = await postRating.loadAggregatesForPosts(makeEnv({ DB: db }), [5, 6, 7]);
		expect(map.size).toBe(2);
		expect(map.get(5)?.total).toBe(2);
		expect(map.get(6)?.coins.sum).toBe(4);
		expect(map.has(7)).toBe(false);
		expect(calls[0]?.sql).toContain("revoked_at = 0");
		expect(calls[0]?.sql).toContain("GROUP BY post_id");
		expect(calls[0]?.params).toEqual([5, 6, 7]);
	});
});
