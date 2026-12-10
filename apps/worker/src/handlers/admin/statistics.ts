// Admin statistics handlers — recalculate denormalized counters in cursor-based KV jobs.

import { invalidateAdminEntityCache } from "../../lib/cache/admin-entity-read";
import {
	bumpThreadListGen,
	bumpThreadListGenAll,
	invalidateStatisticsReports,
	invalidateThreadReading,
} from "../../lib/cache/invalidate";
import { cacheDelete } from "../../lib/cache/wrap";
import type { Env } from "../../lib/env";
import { jsonNoStoreResponse } from "../../lib/response";
import {
	makeInitialPayload,
	readJob,
	STATS_JOB_KINDS,
	type StatsJobKind,
	type StatsJobPayload,
	type StatsJobTicker,
	type TickResult,
	tickJob,
} from "../../lib/stats-job";
import { errorResponse } from "../../middleware/error";

// D1 caps prepared statements at 100 bound variables; keep IN chunks strictly below 100.
const IN_CHUNK = 90;
const BATCH_SIZE = 90;
const KV_CHUNK = 50;

// ─── Shared Job & Batch Utilities ────────────────────────────────

async function writeBatches(env: Env, statements: D1PreparedStatement[]): Promise<void> {
	for (let i = 0; i < statements.length; i += BATCH_SIZE) {
		const slice = statements.slice(i, i + BATCH_SIZE);
		const result = await env.DB.batch(slice);
		if (result.length !== slice.length || result.some((row) => !row.success)) {
			throw new Error("Statistics writes were not confirmed");
		}
	}
}

async function queryMapInChunks<TRow, TVal>(
	env: Env,
	ids: number[],
	sqlForChunk: (placeholders: string) => string,
	extract: (row: TRow) => [number, TVal],
): Promise<Map<number, TVal>> {
	const map = new Map<number, TVal>();
	for (let i = 0; i < ids.length; i += IN_CHUNK) {
		const chunk = ids.slice(i, i + IN_CHUNK);
		if (chunk.length === 0) continue;
		const placeholders = chunk.map(() => "?").join(",");
		const result = await env.DB.prepare(sqlForChunk(placeholders))
			.bind(...chunk)
			.all();
		if (!result.success) throw new Error("Statistics source query was not confirmed");
		for (const row of result.results as unknown as TRow[]) {
			const [key, val] = extract(row);
			map.set(key, val);
		}
	}
	return map;
}

function finishEmptyTick(prev: StatsJobPayload, now: number): StatsJobPayload {
	return {
		...prev,
		status: "done",
		total: prev.processed,
		lastBatchUpdated: 0,
		finishedAt: now,
		lastTickAt: now,
	};
}

function advanceCursorTick(
	prev: StatsJobPayload,
	scannedCount: number,
	updatedCount: number,
	nextCursor: number,
	now: number,
): StatsJobPayload {
	const newProcessed = prev.processed + scannedCount;
	const isFinal = scannedCount < prev.batchSize;
	return {
		...prev,
		cursor: nextCursor,
		processed: newProcessed,
		total: isFinal ? newProcessed : prev.total,
		updated: prev.updated + updatedCount,
		lastBatchUpdated: updatedCount,
		status: isFinal ? "done" : "running",
		finishedAt: isFinal ? now : null,
		lastTickAt: now,
	};
}

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
	const text = await request.text();
	if (!text) return {};
	try {
		const parsed = JSON.parse(text);
		if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
			return parsed as Record<string, unknown>;
		}
		return null;
	} catch {
		return null;
	}
}

function tickResultToResponse(result: TickResult, origin: string | undefined): Response {
	switch (result.code) {
		case "ok":
			return jsonNoStoreResponse(result.payload, origin);
		case "locked":
			return errorResponse(
				"CONCURRENT_TICK",
				409,
				{ payload: result.payload as unknown as Record<string, unknown> },
				origin,
			);
		case "running":
			return errorResponse(
				"RUNNING_JOB_EXISTS",
				409,
				{ payload: result.payload as unknown as Record<string, unknown> },
				origin,
			);
		case "error":
			return errorResponse(
				"RECALC_FAILED",
				500,
				{
					error: result.error,
					payload: result.payload as unknown as Record<string, unknown>,
				},
				origin,
			);
	}
}

function createRecalcHandler(ticker: StatsJobTicker) {
	return async (request: Request, env: Env): Promise<Response> => {
		const origin = request.headers.get("Origin") ?? undefined;
		const body = await readJsonBody(request);
		if (body === null) {
			return errorResponse("INVALID_BODY", 400, undefined, origin);
		}
		return tickResultToResponse(await tickJob(env, ticker, body), origin);
	};
}

// ─── POST /api/admin/statistics/recalc-forums ────────────────────

interface ForumLastThreadRow {
	forum_id: number;
	id: number;
	subject: string;
	last_post_at: number;
	last_poster: string;
	last_poster_id: number;
}

export const forumsTicker: StatsJobTicker = {
	kind: "forums",
	initialize: async (env) => {
		const row = await env.DB.prepare("SELECT COUNT(*) as cnt FROM forums").first<{ cnt: number }>();
		return makeInitialPayload({ kind: "forums", total: row?.cnt ?? 0, params: {} });
	},

	advance: async (env, prev) => {
		const now = Date.now();
		const forumsResult = await env.DB.prepare(
			"SELECT id FROM forums WHERE id > ? ORDER BY id LIMIT ?",
		)
			.bind(prev.cursor, prev.batchSize)
			.all();
		if (!forumsResult.success) throw new Error("Statistics enumeration was not confirmed");
		const batch = forumsResult.results as unknown as { id: number }[];
		if (batch.length === 0) return finishEmptyTick(prev, now);

		const forumIds = batch.map((f) => f.id);
		const [threadMap, postMap, lastThreadMap] = await Promise.all([
			queryMapInChunks<{ forum_id: number; cnt: number }, number>(
				env,
				forumIds,
				(ph) =>
					`SELECT forum_id, COUNT(*) as cnt FROM threads WHERE forum_id IN (${ph}) GROUP BY forum_id`,
				(r) => [r.forum_id, r.cnt],
			),
			queryMapInChunks<{ forum_id: number; cnt: number }, number>(
				env,
				forumIds,
				(ph) =>
					`SELECT forum_id, COUNT(*) as cnt FROM posts WHERE forum_id IN (${ph}) GROUP BY forum_id`,
				(r) => [r.forum_id, r.cnt],
			),
			queryMapInChunks<ForumLastThreadRow, ForumLastThreadRow>(
				env,
				forumIds,
				(ph) => `
					SELECT forum_id, id, subject, last_post_at, last_poster, last_poster_id FROM (
						SELECT
							forum_id, id, subject, last_post_at, last_poster, last_poster_id,
							ROW_NUMBER() OVER (PARTITION BY forum_id ORDER BY last_post_at DESC, id DESC) AS rn
						FROM threads
						WHERE forum_id IN (${ph})
					)
					WHERE rn = 1
				`,
				(r) => [r.forum_id, r],
			),
		]);

		const statements = batch.map((forum) => {
			const lastThread = lastThreadMap.get(forum.id);
			return env.DB.prepare(
				`UPDATE forums SET
					threads = ?,
					posts = ?,
					last_thread_id = ?,
					last_post_at = ?,
					last_poster = ?,
					last_poster_id = ?,
					last_thread_subject = ?
				WHERE id = ?`,
			).bind(
				threadMap.get(forum.id) ?? 0,
				postMap.get(forum.id) ?? 0,
				lastThread?.id ?? 0,
				lastThread?.last_post_at ?? 0,
				lastThread?.last_poster ?? "",
				lastThread?.last_poster_id ?? 0,
				lastThread?.subject ?? "",
				forum.id,
			);
		});
		await writeBatches(env, statements);

		const nextCursor = batch[batch.length - 1]?.id ?? prev.cursor;
		return advanceCursorTick(prev, batch.length, batch.length, nextCursor, now);
	},

	finalize: async (env, payload) => {
		if (payload.updated > 0) {
			await Promise.all([
				invalidateStatisticsReports(env),
				invalidateAdminEntityCache(env, "forums"),
			]);
		}
	},
};

export const recalcForums = createRecalcHandler(forumsTicker);

// ─── POST /api/admin/statistics/recalc-threads ───────────────────

interface ThreadBatchRow {
	id: number;
	created_at: number;
	author_name: string;
	author_id: number;
	anonymous_author: number;
}

interface LastPostRow {
	thread_id: number;
	created_at: number;
	author_name: string;
	author_id: number;
	anonymous: number;
}

function parseForumIdParam(raw: unknown): number | null {
	return typeof raw === "number" && Number.isFinite(raw) && raw > 0 && Number.isInteger(raw)
		? raw
		: null;
}

export const threadsTicker: StatsJobTicker = {
	kind: "threads",
	initialize: async (env, body) => {
		const forumId = parseForumIdParam(body.forumId);
		const row =
			forumId !== null
				? await env.DB.prepare("SELECT COUNT(*) as cnt FROM threads WHERE forum_id = ?")
						.bind(forumId)
						.first<{ cnt: number }>()
				: await env.DB.prepare("SELECT COUNT(*) as cnt FROM threads").first<{ cnt: number }>();
		return makeInitialPayload({ kind: "threads", total: row?.cnt ?? 0, params: { forumId } });
	},

	advance: async (env, prev) => {
		const forumId = parseForumIdParam((prev.params as { forumId?: unknown }).forumId);
		const now = Date.now();
		const threadsResult =
			forumId !== null
				? await env.DB.prepare(
						"SELECT id, created_at, author_name, author_id, anonymous_author FROM threads WHERE forum_id = ? AND id > ? ORDER BY id LIMIT ?",
					)
						.bind(forumId, prev.cursor, prev.batchSize)
						.all()
				: await env.DB.prepare(
						"SELECT id, created_at, author_name, author_id, anonymous_author FROM threads WHERE id > ? ORDER BY id LIMIT ?",
					)
						.bind(prev.cursor, prev.batchSize)
						.all();
		if (!threadsResult.success) throw new Error("Statistics enumeration was not confirmed");
		const batch = threadsResult.results as unknown as ThreadBatchRow[];
		if (batch.length === 0) return finishEmptyTick(prev, now);

		const threadIds = batch.map((t) => t.id);
		const [replyMap, lastPostMap] = await Promise.all([
			queryMapInChunks<{ thread_id: number; cnt: number }, number>(
				env,
				threadIds,
				(ph) =>
					`SELECT thread_id, COUNT(*) - 1 as cnt FROM posts WHERE thread_id IN (${ph}) GROUP BY thread_id`,
				(r) => [r.thread_id, Math.max(0, r.cnt)],
			),
			queryMapInChunks<LastPostRow, LastPostRow>(
				env,
				threadIds,
				(ph) => `
					SELECT thread_id, created_at, author_name, author_id, anonymous FROM (
						SELECT
							thread_id, created_at, author_name, author_id, anonymous,
							ROW_NUMBER() OVER (PARTITION BY thread_id ORDER BY created_at DESC, id DESC) AS rn
						FROM posts
						WHERE thread_id IN (${ph})
					)
					WHERE rn = 1
				`,
				(r) => [r.thread_id, r],
			),
		]);

		const statements = batch.map((thread) => {
			const lastPost = lastPostMap.get(thread.id);
			const anonLast =
				lastPost !== undefined
					? lastPost.anonymous === 1
						? 1
						: 0
					: thread.anonymous_author === 1
						? 1
						: 0;
			return env.DB.prepare(
				"UPDATE threads SET replies = ?, last_post_at = ?, last_poster = ?, last_poster_id = ?, anonymous_last_poster = ? WHERE id = ?",
			).bind(
				replyMap.get(thread.id) ?? 0,
				lastPost?.created_at ?? thread.created_at,
				lastPost?.author_name ?? thread.author_name,
				lastPost?.author_id ?? thread.author_id,
				anonLast,
				thread.id,
			);
		});
		await writeBatches(env, statements);
		await invalidateThreadReading(env, threadIds);

		const nextCursor = batch[batch.length - 1]?.id ?? prev.cursor;
		return advanceCursorTick(prev, batch.length, batch.length, nextCursor, now);
	},

	finalize: async (env, payload) => {
		if (payload.updated === 0) return;
		const forumId = parseForumIdParam((payload.params as { forumId?: unknown }).forumId);
		await Promise.all([
			invalidateStatisticsReports(env),
			invalidateAdminEntityCache(env, "threads"),
			forumId !== null ? bumpThreadListGen(env, forumId) : bumpThreadListGenAll(env),
		]);
	},
};

export const recalcThreads = createRecalcHandler(threadsTicker);

// ─── POST /api/admin/statistics/recalc-users ─────────────────────

async function invalidateUsersChunked(env: Env, userIds: number[]): Promise<void> {
	for (let i = 0; i < userIds.length; i += KV_CHUNK) {
		await Promise.all(
			userIds.slice(i, i + KV_CHUNK).map(async (id) => {
				await cacheDelete(env, `user:stats:${id}`, "user:stats");
				await cacheDelete(env, `user:self:v2:${id}`, "user:self");
			}),
		);
	}
}

export const usersTicker: StatsJobTicker = {
	kind: "users",
	initialize: async (env) => {
		const row = await env.DB.prepare("SELECT COUNT(*) as cnt FROM users WHERE status >= 0").first<{
			cnt: number;
		}>();
		return makeInitialPayload({ kind: "users", total: row?.cnt ?? 0, params: {} });
	},

	advance: async (env, prev) => {
		const now = Date.now();
		const usersResult = await env.DB.prepare(
			"SELECT id FROM users WHERE status >= 0 AND id > ? ORDER BY id LIMIT ?",
		)
			.bind(prev.cursor, prev.batchSize)
			.all();
		if (!usersResult.success) throw new Error("Statistics enumeration was not confirmed");
		const batch = usersResult.results as unknown as { id: number }[];
		if (batch.length === 0) return finishEmptyTick(prev, now);

		const userIds = batch.map((u) => u.id);
		const [threadMap, postMap, digestMap] = await Promise.all([
			queryMapInChunks<{ author_id: number; cnt: number }, number>(
				env,
				userIds,
				(ph) =>
					`SELECT author_id, COUNT(*) as cnt FROM threads WHERE author_id IN (${ph}) GROUP BY author_id`,
				(r) => [r.author_id, r.cnt],
			),
			queryMapInChunks<{ author_id: number; cnt: number }, number>(
				env,
				userIds,
				(ph) =>
					`SELECT author_id, COUNT(*) as cnt FROM posts WHERE author_id IN (${ph}) GROUP BY author_id`,
				(r) => [r.author_id, r.cnt],
			),
			queryMapInChunks<{ author_id: number; cnt: number }, number>(
				env,
				userIds,
				(ph) =>
					`SELECT author_id, COUNT(*) as cnt FROM threads WHERE digest > 0 AND author_id IN (${ph}) GROUP BY author_id`,
				(r) => [r.author_id, r.cnt],
			),
		]);

		const statements = userIds.map((uid) =>
			env.DB.prepare("UPDATE users SET threads = ?, posts = ?, digest_posts = ? WHERE id = ?").bind(
				threadMap.get(uid) ?? 0,
				postMap.get(uid) ?? 0,
				digestMap.get(uid) ?? 0,
				uid,
			),
		);
		await writeBatches(env, statements);
		await invalidateUsersChunked(env, userIds);

		const nextCursor = batch[batch.length - 1]?.id ?? prev.cursor;
		return advanceCursorTick(prev, batch.length, batch.length, nextCursor, now);
	},

	finalize: async (env, payload) => {
		if (payload.updated > 0) {
			await Promise.all([
				invalidateStatisticsReports(env),
				invalidateAdminEntityCache(env, "users"),
			]);
		}
	},
};

export const recalcUsers = createRecalcHandler(usersTicker);

// ─── POST /api/admin/statistics/recalc-post-forums ───────────────

interface PostBatchRow {
	id: number;
	thread_id: number;
	forum_id: number;
}

export const postForumsTicker: StatsJobTicker = {
	kind: "post-forums",
	initialize: async (env) => {
		const row = await env.DB.prepare("SELECT COUNT(*) as cnt FROM posts").first<{ cnt: number }>();
		return makeInitialPayload({ kind: "post-forums", total: row?.cnt ?? 0, params: {} });
	},

	advance: async (env, prev) => {
		const now = Date.now();
		const postsResult = await env.DB.prepare(
			"SELECT id, thread_id, forum_id FROM posts WHERE id > ? ORDER BY id LIMIT ?",
		)
			.bind(prev.cursor, prev.batchSize)
			.all();
		if (!postsResult.success) throw new Error("Statistics enumeration was not confirmed");
		const batch = postsResult.results as unknown as PostBatchRow[];
		if (batch.length === 0) return finishEmptyTick(prev, now);

		const threadIds = Array.from(new Set(batch.map((p) => p.thread_id)));
		const threadForumMap = await queryMapInChunks<{ id: number; forum_id: number }, number>(
			env,
			threadIds,
			(ph) => `SELECT id, forum_id FROM threads WHERE id IN (${ph})`,
			(r) => [r.id, r.forum_id],
		);

		const mismatched: { id: number; forum_id: number; thread_id: number }[] = [];
		for (const post of batch) {
			const canonical = threadForumMap.get(post.thread_id);
			if (canonical !== undefined && post.forum_id !== canonical) {
				mismatched.push({ id: post.id, forum_id: canonical, thread_id: post.thread_id });
			}
		}

		if (mismatched.length > 0) {
			const statements = mismatched.map((row) =>
				env.DB.prepare("UPDATE posts SET forum_id = ? WHERE id = ?").bind(row.forum_id, row.id),
			);
			await writeBatches(env, statements);
		}

		await invalidateThreadReading(
			env,
			mismatched.map((row) => row.thread_id),
			{ posts: true },
		);

		const nextCursor = batch[batch.length - 1]?.id ?? prev.cursor;
		return advanceCursorTick(prev, batch.length, mismatched.length, nextCursor, now);
	},

	finalize: async (env, payload) => {
		if (payload.updated > 0) {
			await Promise.all([
				invalidateStatisticsReports(env),
				invalidateAdminEntityCache(env, "posts"),
			]);
		}
	},
};

export const recalcPostForumIds = createRecalcHandler(postForumsTicker);

// ─── GET /api/admin/statistics/job/:kind ─────────────────────────

export const getStatsJob = async (request: Request, env: Env): Promise<Response> => {
	const origin = request.headers.get("Origin") ?? undefined;
	const segments = new URL(request.url).pathname.split("/").filter(Boolean);
	const rawKind = segments[segments.length - 1] ?? "";
	if (!(STATS_JOB_KINDS as readonly string[]).includes(rawKind)) {
		return errorResponse("INVALID_KIND", 400, { kind: rawKind }, origin);
	}
	const payload = await readJob(env, rawKind as StatsJobKind);
	return jsonNoStoreResponse(payload, origin);
};
