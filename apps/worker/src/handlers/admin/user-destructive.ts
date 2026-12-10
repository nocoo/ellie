import {
	type AdminLogActor,
	resolveActor,
	sanitizeAdminLogDetails,
	writeAdminLog,
} from "../../lib/adminLog";
import {
	bumpDigestGen,
	bumpPostAttachmentsGen,
	bumpThreadListGenAll,
	invalidateThreadListForForums,
	invalidateThreadReading,
	invalidateUserCaches,
} from "../../lib/cache/invalidate";
import { confirmedBatch, confirmedRun } from "../../lib/d1-write";
import type { Env } from "../../lib/env";
import { parsePathSegment } from "../../lib/parseId";
import { buildContentRecalcStatements } from "../../lib/recalcMetadata";
import { jsonNoStoreResponse } from "../../lib/response";
import { deleteUserContent, readUserContentSnapshot } from "../../lib/userContentDelete";
import { buildUserCounterDecrementStatements } from "../../lib/userCounters";
import { buildTombstoneStatement } from "../../lib/userTombstone";
import { STICKY_GLOBAL } from "../../lib/visibility";
import { errorResponse } from "../../middleware/error";
import { invalidateRecommendedCache } from "../recommended";

const USER_CACHE_FAN_OUT_CHUNK = 50;

export async function invalidateUserCachesForIds(env: Env, ids: number[]): Promise<void> {
	const unique = [...new Set(ids)];
	if (unique.length === 0) return;
	for (let i = 0; i < unique.length; i += USER_CACHE_FAN_OUT_CHUNK) {
		const chunk = unique.slice(i, i + USER_CACHE_FAN_OUT_CHUNK);
		await Promise.all(chunk.map((uid) => invalidateUserCaches(env, uid)));
	}
}

export async function loadNonPurgedUser<T extends { id: number; status: number }>(
	request: Request,
	env: Env,
	columns: string,
): Promise<{ origin: string | undefined; id: number; existing: T } | Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const id = parsePathSegment(request, 1);
	if (id === null) {
		return errorResponse("INVALID_REQUEST", 400, { message: "Invalid user ID" }, origin);
	}
	const existing = await env.DB.prepare(`SELECT ${columns} FROM users WHERE id = ?`)
		.bind(id)
		.first<T>();
	if (!existing) return errorResponse("USER_NOT_FOUND", 404, undefined, origin);
	if (existing.status === -99) return errorResponse("ALREADY_PURGED", 409, undefined, origin);
	return { origin, id, existing };
}

function buildContentDeletionInvalidations(
	env: Env,
	userId: number,
	result: Awaited<ReturnType<typeof deleteUserContent>>,
): Promise<unknown>[] {
	const ops: Promise<unknown>[] = [
		invalidateThreadListForForums(env, result.affectedForumIds),
		invalidateThreadReading(env, result.affectedThreadIds, { posts: true }),
		...result.affectedForumIds.map((forumId) => invalidateRecommendedCache(env, forumId)),
		invalidateUserCachesForIds(env, [userId, ...result.collateralAuthorIds]),
	];
	if (result.hadDigestThread) ops.push(bumpDigestGen(env));
	if (result.hadGlobalThread) ops.push(bumpThreadListGenAll(env));
	return ops;
}

export const ban = async (request: Request, env: Env): Promise<Response> => {
	const loaded = await loadNonPurgedUser<{ id: number; status: number; role: number }>(
		request,
		env,
		"id, status, role",
	);
	if (loaded instanceof Response) return loaded;
	const { origin, id, existing } = loaded;

	let body: Record<string, unknown>;
	try {
		body = (await request.json()) as Record<string, unknown>;
	} catch {
		body = {};
	}

	if (body.deleteContent !== true) {
		const written = await confirmedRun(
			env.DB.prepare("UPDATE users SET status = -1 WHERE id = ?").bind(id),
		);
		await Promise.all([
			written.meta.changes > 0 && existing.status !== -1
				? invalidateUserCachesForIds(env, [id])
				: Promise.resolve(),
			writeAdminLog(env, resolveActor(request, env), {
				action: "user.ban",
				targetType: "user",
				targetId: id,
				details: { mode: "ban", deletedContent: false },
			}),
		]);
		return jsonNoStoreResponse({ banned: true, id, contentDeleted: false }, origin);
	}

	const result = await deleteUserContent(env, id);
	await Promise.all([
		writeAdminLog(env, resolveActor(request, env), {
			action: "user.ban",
			targetType: "user",
			targetId: id,
			details: {
				mode: "ban_delete_content",
				deletedContent: true,
				deletedThreads: result.threadsDeleted,
				deletedPosts: result.postsDeleted,
			},
		}),
		...buildContentDeletionInvalidations(env, id, result),
	]);

	return jsonNoStoreResponse(
		{
			banned: true,
			id,
			contentDeleted: true,
			threadsDeleted: result.threadsDeleted,
			postsDeleted: result.postsDeleted,
		},
		origin,
	);
};

export const unban = async (request: Request, env: Env): Promise<Response> => {
	const loaded = await loadNonPurgedUser<{ id: number; status: number; role: number }>(
		request,
		env,
		"id, status, role",
	);
	if (loaded instanceof Response) return loaded;
	const { origin, id, existing } = loaded;

	if (existing.status !== -1) {
		return errorResponse(
			"INVALID_REQUEST",
			400,
			{ message: "User is not currently banned" },
			origin,
		);
	}

	const written = await confirmedRun(
		env.DB.prepare("UPDATE users SET status = 0 WHERE id = ?").bind(id),
	);
	await Promise.all([
		written.meta.changes > 0 ? invalidateUserCachesForIds(env, [id]) : Promise.resolve(),
		writeAdminLog(env, resolveActor(request, env), {
			action: "user.unban",
			targetType: "user",
			targetId: id,
			details: { previousStatus: existing.status },
		}),
	]);

	return jsonNoStoreResponse({ unbanned: true, id, previousStatus: existing.status }, origin);
};

export const nuke = async (request: Request, env: Env): Promise<Response> => {
	const loaded = await loadNonPurgedUser<{ id: number; status: number; role: number }>(
		request,
		env,
		"id, status, role",
	);
	if (loaded instanceof Response) return loaded;
	const { origin, id } = loaded;

	const result = await deleteUserContent(env, id, { resetCredits: true });
	await Promise.all([
		...buildContentDeletionInvalidations(env, id, result),
		writeAdminLog(env, resolveActor(request, env), {
			action: "user.nuke",
			targetType: "user",
			targetId: id,
			details: {
				deletedThreads: result.threadsDeleted,
				deletedPosts: result.postsDeleted,
			},
		}),
	]);

	return jsonNoStoreResponse(
		{
			nuked: true,
			id,
			threadsDeleted: result.threadsDeleted,
			postsDeleted: result.postsDeleted,
		},
		origin,
	);
};

// ─── D4-b POST /api/admin/users/:id/purge ────────────────────────────────────
// Delete user content + tombstone the user row in one D1 batch, then best-effort R2 cleanup.
// Audit tables (reports, admin_logs, ip_bans, censor_words, announcements) are intentionally
// preserved; purged_by is 0 (system actor) because admin sessions do not map to numeric users.id.

interface PurgeOwnedThread {
	id: number;
	forum_id: number;
	digest: number;
	sticky: number;
}
interface PurgeOwnedThreadPost {
	id: number;
	author_id: number;
}
interface PurgeStandalonePost {
	id: number;
	thread_id: number;
	forum_id: number;
}
interface PurgeAttachment {
	file_path: string;
	post_id: number;
}

interface PurgeTarget {
	id: number;
	username: string;
	status: number;
	role: number;
	avatar_path: string;
}

interface PurgePreflight {
	ownedThreads: PurgeOwnedThread[];
	ownedThreadIds: number[];
	ownedThreadPosts: PurgeOwnedThreadPost[];
	standalonePosts: PurgeStandalonePost[];
	allDeletedPostIds: number[];
	survivorThreadIds: number[];
	affectedForumIds: number[];
	collateralAuthorDelta: Map<number, number>;
	attachmentKeys: string[];
	attachmentPostIds: number[];
	hadDigestThread: boolean;
	hadGlobalThread: boolean;
	commentCount: number;
	attachmentCount: number;
	messageCount: number;
}

async function parsePurgeBody(
	request: Request,
): Promise<{ ok: true } | { ok: false; res: Response }> {
	const origin = request.headers.get("Origin") ?? undefined;
	let body: Record<string, unknown>;
	try {
		body = (await request.json()) as Record<string, unknown>;
	} catch {
		return {
			ok: false,
			res: errorResponse(
				"INVALID_BODY",
				400,
				{ message: 'purge requires { confirm: "ok" } body' },
				origin,
			),
		};
	}
	const confirm = body?.confirm;
	if (typeof confirm !== "string") {
		return {
			ok: false,
			res: errorResponse("INVALID_BODY", 400, { message: "confirm must be a string" }, origin),
		};
	}
	if (confirm !== "ok") {
		return {
			ok: false,
			res: errorResponse("CONFIRM_MISMATCH", 400, { message: 'confirm must equal "ok"' }, origin),
		};
	}
	return { ok: true };
}

function checkPurgeGuards(target: PurgeTarget | null, origin: string | undefined): Response | null {
	if (!target) return errorResponse("USER_NOT_FOUND", 404, undefined, origin);
	if (target.role > 0) return errorResponse("CANNOT_PURGE_STAFF", 403, undefined, origin);
	return null;
}

function buildAuthorContentWhere(
	authorId: number,
	allDeletedPostIds: number[],
	ownedThreadIds: number[],
): { where: string; binds: unknown[] } {
	const parts: string[] = ["author_id = ?"];
	const binds: unknown[] = [authorId];
	if (allDeletedPostIds.length > 0) {
		parts.push("post_id IN (SELECT value FROM json_each(?))");
		binds.push(JSON.stringify(allDeletedPostIds));
	}
	if (ownedThreadIds.length > 0) {
		parts.push("thread_id IN (SELECT value FROM json_each(?))");
		binds.push(JSON.stringify(ownedThreadIds));
	}
	return { where: parts.join(" OR "), binds };
}

async function purgePreflight(env: Env, id: number): Promise<PurgePreflight> {
	const { threads: ownedThreads, posts } = await readUserContentSnapshot(env, id);
	const ownedThreadIds = ownedThreads.map((t) => t.id);
	const ownedIds = new Set(ownedThreadIds);
	const ownedThreadPosts = posts.filter((p) => ownedIds.has(p.thread_id));
	const standalonePosts = posts.filter((p) => !ownedIds.has(p.thread_id));
	const allDeletedPostIds = posts.map((p) => p.id);

	const survivorThreadIds = Array.from(new Set(standalonePosts.map((p) => p.thread_id))).filter(
		(tid) => !ownedThreadIds.includes(tid),
	);
	const affectedForumIds = Array.from(
		new Set([...ownedThreads.map((t) => t.forum_id), ...standalonePosts.map((p) => p.forum_id)]),
	);

	const collateralAuthorDelta = new Map<number, number>();
	for (const p of ownedThreadPosts) {
		if (p.author_id === id) continue;
		collateralAuthorDelta.set(p.author_id, (collateralAuthorDelta.get(p.author_id) ?? 0) + 1);
	}

	const attWhere = buildAuthorContentWhere(id, allDeletedPostIds, ownedThreadIds);

	const [r2KeysRes, attCountRow, commentRow, messageCountRow] = await Promise.all([
		env.DB.prepare(`SELECT DISTINCT file_path, post_id FROM attachments WHERE ${attWhere.where}`)
			.bind(...attWhere.binds)
			.all<PurgeAttachment>(),
		env.DB.prepare(`SELECT COUNT(DISTINCT id) as cnt FROM attachments WHERE ${attWhere.where}`)
			.bind(...attWhere.binds)
			.first<{ cnt: number }>(),
		env.DB.prepare(`SELECT COUNT(DISTINCT id) as cnt FROM post_comments WHERE ${attWhere.where}`)
			.bind(...attWhere.binds)
			.first<{ cnt: number }>(),
		env.DB.prepare("SELECT COUNT(*) as cnt FROM messages WHERE sender_id = ? OR receiver_id = ?")
			.bind(id, id)
			.first<{ cnt: number }>(),
	]);

	if (!r2KeysRes.success) throw new Error("Purge attachment snapshot failed");
	const attachmentKeys = [...new Set(r2KeysRes.results.map((a) => a.file_path).filter(Boolean))];
	const attachmentPostIds = [...new Set(r2KeysRes.results.map((a) => a.post_id))].filter(
		(postId) => Number.isSafeInteger(postId) && postId > 0,
	);
	const attachmentCount = attCountRow?.cnt ?? 0;
	const commentCount = commentRow?.cnt ?? 0;
	const messageCount = messageCountRow?.cnt ?? 0;

	return {
		ownedThreads,
		ownedThreadIds,
		ownedThreadPosts,
		standalonePosts,
		allDeletedPostIds,
		survivorThreadIds,
		affectedForumIds,
		collateralAuthorDelta,
		attachmentKeys,
		attachmentPostIds,
		hadDigestThread:
			ownedThreads.some((thread) => thread.digest > 0) ||
			posts.some((post) => (post.thread_digest ?? 0) > 0),
		hadGlobalThread:
			ownedThreads.some((thread) => thread.sticky === STICKY_GLOBAL) ||
			posts.some((post) => post.thread_sticky === STICKY_GLOBAL),
		commentCount,
		attachmentCount,
		messageCount,
	};
}

function buildPurgeBatch(
	env: Env,
	id: number,
	pre: PurgePreflight,
	nowSec: number,
	actor: AdminLogActor,
): D1PreparedStatement[] {
	const stmts: D1PreparedStatement[] = [];
	const { allDeletedPostIds, ownedThreadIds } = pre;

	const authorWhere = buildAuthorContentWhere(id, allDeletedPostIds, ownedThreadIds);
	stmts.push(
		env.DB.prepare(`DELETE FROM post_comments WHERE ${authorWhere.where}`).bind(
			...authorWhere.binds,
		),
	);
	stmts.push(
		env.DB.prepare(`DELETE FROM attachments WHERE ${authorWhere.where}`).bind(...authorWhere.binds),
	);

	if (allDeletedPostIds.length > 0) {
		stmts.push(
			env.DB.prepare("DELETE FROM posts WHERE id IN (SELECT value FROM json_each(?))").bind(
				JSON.stringify(allDeletedPostIds),
			),
		);
	}
	if (ownedThreadIds.length > 0) {
		const threadIdsJson = JSON.stringify(ownedThreadIds);
		stmts.push(
			env.DB.prepare(
				"DELETE FROM forum_recommended_threads WHERE thread_id IN (SELECT value FROM json_each(?))",
			).bind(threadIdsJson),
		);
		stmts.push(
			env.DB.prepare("DELETE FROM threads WHERE id IN (SELECT value FROM json_each(?))").bind(
				threadIdsJson,
			),
		);
	}
	stmts.push(
		env.DB.prepare("DELETE FROM messages WHERE sender_id = ? OR receiver_id = ?").bind(id, id),
	);

	stmts.push(
		...buildContentRecalcStatements(env, pre.survivorThreadIds, pre.affectedForumIds),
		...buildUserCounterDecrementStatements(env, pre.collateralAuthorDelta, "posts", id),
		env.DB.prepare(
			`INSERT INTO admin_logs (admin_id, admin_name, action, target_type, target_id, details, ip, created_at)
			 SELECT ?, ?, 'user.purge', 'user', ?, ?, ?, ?
			 WHERE EXISTS (SELECT 1 FROM users WHERE id = ? AND status != -99)`,
		).bind(
			actor.adminId,
			actor.adminName,
			id,
			sanitizeAdminLogDetails({
				deletedThreads: pre.ownedThreads.length,
				deletedPosts: pre.allDeletedPostIds.length,
				deletedComments: pre.commentCount,
				deletedAttachments: pre.attachmentCount,
				deletedMessages: pre.messageCount,
				actorEmail: actor.adminEmail,
			}),
			actor.ip,
			nowSec,
			id,
		),
	);

	stmts.push(buildTombstoneStatement(env, id, 0, nowSec));
	return stmts;
}

async function purgeR2Cleanup(
	env: Env,
	keys: string[],
): Promise<{ deletedCount: number; failed: { key: string; error: string }[] }> {
	const failed: { key: string; error: string }[] = [];
	let deletedCount = 0;
	for (let offset = 0; offset < keys.length; offset += 1000) {
		const batch = keys.slice(offset, offset + 1000);
		try {
			await env.R2.delete(batch);
			deletedCount += batch.length;
		} catch (err) {
			const error = err instanceof Error ? err.message : String(err);
			for (const key of batch) failed.push({ key, error });
		}
	}
	return { deletedCount, failed };
}

async function purgeObjectKeys(
	env: Env,
	target: PurgeTarget,
	attachmentKeys: string[],
): Promise<string[]> {
	const keys = new Set(attachmentKeys);
	if (target.avatar_path) {
		const reference = await env.DB.prepare(
			"SELECT id FROM users WHERE avatar_path = ? AND avatar_path != '' AND id != ? LIMIT 1",
		)
			.bind(target.avatar_path, target.id)
			.first<{ id: number }>();
		if (reference) keys.delete(target.avatar_path);
		else keys.add(target.avatar_path);
	}
	return [...keys];
}

export const purge = async (request: Request, env: Env): Promise<Response> => {
	const origin = request.headers.get("Origin") ?? undefined;
	const id = parsePathSegment(request, 1);
	if (id === null) {
		return errorResponse("INVALID_REQUEST", 400, { message: "Invalid user ID" }, origin);
	}

	const actorEmail = request.headers.get("X-Admin-Actor-Email") ?? "";
	const actorName = request.headers.get("X-Admin-Actor-Name") ?? "";

	const parsed = await parsePurgeBody(request);
	if (!parsed.ok) return parsed.res;

	const existing = await env.DB.prepare(
		"SELECT id, username, status, role, avatar_path FROM users WHERE id = ?",
	)
		.bind(id)
		.first<PurgeTarget>();
	const guard = checkPurgeGuards(existing, origin);
	if (guard) return guard;
	const target = existing as PurgeTarget;
	if (target.status === -99) {
		return jsonNoStoreResponse({ purged: true, id, alreadyPurged: true }, origin);
	}

	const pre = await purgePreflight(env, id);
	const nowSec = Math.floor(Date.now() / 1000);
	const stmts = buildPurgeBatch(env, id, pre, nowSec, resolveActor(request, env));

	try {
		await confirmedBatch(env, stmts);
	} catch (err) {
		console.error("[purge] DB batch failed", { userId: id, err });
		// A transport drop can hide a committed transaction; verify tombstone before reporting failure.
		let committed = false;
		try {
			const row = await env.DB.prepare("SELECT status FROM users WHERE id = ?")
				.bind(id)
				.first<{ status: number }>();
			committed = row?.status === -99;
		} catch (readError) {
			console.error("[purge] Cannot confirm commit", { userId: id, err: readError });
		}
		if (!committed) return errorResponse("PURGE_DB_FAILED", 500, undefined, origin);
	}

	const purgeOps: Promise<unknown>[] = [
		invalidateThreadListForForums(env, pre.affectedForumIds),
		invalidateThreadReading(env, [...pre.ownedThreadIds, ...pre.survivorThreadIds], {
			posts: true,
		}),
		...pre.affectedForumIds.map((forumId) => invalidateRecommendedCache(env, forumId)),
		invalidateUserCachesForIds(env, [id, ...pre.collateralAuthorDelta.keys()]),
	];
	if (pre.hadDigestThread) purgeOps.push(bumpDigestGen(env));
	if (pre.hadGlobalThread) purgeOps.push(bumpThreadListGenAll(env));
	const invalidations = await Promise.allSettled(purgeOps);
	for (const result of invalidations) {
		if (result.status === "rejected") {
			console.warn("[purge] Cache invalidation failed", { userId: id, err: result.reason });
		}
	}
	for (let start = 0; start < pre.attachmentPostIds.length; start += 50) {
		await Promise.all(
			pre.attachmentPostIds
				.slice(start, start + 50)
				.map((postId) => bumpPostAttachmentsGen(env, postId)),
		);
	}

	const r2 = await purgeR2Cleanup(env, await purgeObjectKeys(env, target, pre.attachmentKeys));

	return jsonNoStoreResponse(
		{
			purged: true,
			id,
			deleted: {
				threads: pre.ownedThreads.length,
				posts: pre.allDeletedPostIds.length,
				comments: pre.commentCount,
				attachments: pre.attachmentCount,
				messages: pre.messageCount,
			},
			audit: { actorEmail, actorName },
			r2: { deletedCount: r2.deletedCount, failed: r2.failed },
		},
		origin,
	);
};
