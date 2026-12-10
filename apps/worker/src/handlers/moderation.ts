// Moderation handlers — Key A + JWT + role ∈ {Admin, SuperMod, Mod}
// Forum-frontend operations used by moderators (not admin console operations).

import {
	canAccessAdmin,
	canDeletePost,
	canDeleteThread,
	canEditPost,
	canModerate,
	canMoveThread,
} from "@ellie/types";
import { invalidateAdminEntityCache } from "../lib/cache/admin-entity-read";
import {
	bumpDigestGen,
	bumpPostAttachmentsGen,
	bumpPostEntityGen,
	bumpThreadListGenAll,
	bumpThreadMetaGen,
	invalidateForumVolatileV2,
	invalidateThreadListForForums,
	invalidateThreadReading,
	invalidateUserCaches,
} from "../lib/cache/invalidate";
import { buildDeletePostStatements, buildDeleteThreadChildStatements } from "../lib/contentDelete";
import { confirmedBatch, confirmedRun } from "../lib/d1-write";
import type { Env } from "../lib/env";
import { parseIdFromPath, parsePathSegment } from "../lib/parseId";
import {
	getForumForPermission,
	getPostForPermission,
	getThreadForPermission,
	getUserForPermission,
} from "../lib/permissionHelpers";
import { buildContentRecalcStatements, recalcForumMetadata } from "../lib/recalcMetadata";
import { jsonResponse } from "../lib/response";
import { deleteUserContent } from "../lib/userContentDelete";
import { buildUserCounterDecrementStatements } from "../lib/userCounters";
import { STICKY_FORUM, STICKY_GLOBAL, STICKY_NONE } from "../lib/visibility";
import { moderationMiddleware } from "../middleware/auth";
import { errorResponse } from "../middleware/error";
import { invalidateRecommendedCache } from "./recommended";

// ─── Shared Helpers ──────────────────────────────────────────────

const STICKY_MAP: Record<string, number> = {
	none: STICKY_NONE,
	forum: STICKY_FORUM,
	global: STICKY_GLOBAL,
};

async function parseModJsonBody(
	request: Request,
	origin?: string,
): Promise<Record<string, unknown> | Response> {
	try {
		return (await request.json()) as Record<string, unknown>;
	} catch {
		return errorResponse("INVALID_BODY", 400, { message: "Invalid JSON body" }, origin);
	}
}

async function loadPermPair(env: Env, actorUserId: number, forumId: number, origin?: string) {
	const [user, forum] = await Promise.all([
		getUserForPermission(env, actorUserId),
		getForumForPermission(env, forumId),
	]);
	if (!user || !forum) {
		return errorResponse(
			"INTERNAL_ERROR",
			500,
			{ message: "Failed to fetch permission data" },
			origin,
		);
	}
	return { user, forum };
}

async function loadModThreadAction(
	request: Request,
	env: Env,
	validateBody: (body: Record<string, unknown>, origin?: string) => Response | undefined,
) {
	const origin = request.headers.get("Origin") ?? undefined;
	const authResult = await moderationMiddleware(request, env);
	if (authResult instanceof Response) return authResult;

	const threadId = parsePathSegment(request, 1);
	if (threadId === null) {
		return errorResponse("INVALID_REQUEST", 400, { message: "Invalid thread ID" }, origin);
	}

	const body = await parseModJsonBody(request, origin);
	if (body instanceof Response) return body;

	const bodyError = validateBody(body, origin);
	if (bodyError) return bodyError;

	const thread = await getThreadForPermission(env, threadId);
	if (!thread) return errorResponse("THREAD_NOT_FOUND", 404, undefined, origin);

	const perm = await loadPermPair(env, authResult.user.userId, thread.forumId, origin);
	if (perm instanceof Response) return perm;

	if (!canModerate(perm.user, perm.forum)) {
		return errorResponse(
			"FORBIDDEN",
			403,
			{ message: "No permission to moderate this forum" },
			origin,
		);
	}

	return { origin, threadId, thread, body };
}

interface TargetModUser {
	id: number;
	username: string;
	status: number;
	role: number;
}

async function loadModTargetUser(
	request: Request,
	env: Env,
	forbiddenMessage: string,
	columns: string,
): Promise<{ origin: string | undefined; userId: number; targetUser: TargetModUser } | Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const authResult = await moderationMiddleware(request, env);
	if (authResult instanceof Response) return authResult;

	const userId = parsePathSegment(request, 1);
	if (userId === null) {
		return errorResponse("INVALID_REQUEST", 400, { message: "Invalid user ID" }, origin);
	}

	const [user, targetUser] = await Promise.all([
		getUserForPermission(env, authResult.user.userId),
		env.DB.prepare(`SELECT ${columns} FROM users WHERE id = ?`).bind(userId).first<TargetModUser>(),
	]);

	if (!user) {
		return errorResponse("INTERNAL_ERROR", 500, { message: "Failed to fetch user data" }, origin);
	}
	if (!canAccessAdmin(user)) {
		return errorResponse("FORBIDDEN", 403, { message: forbiddenMessage }, origin);
	}
	if (!targetUser) {
		return errorResponse("USER_NOT_FOUND", 404, undefined, origin);
	}

	return { origin, userId, targetUser };
}

async function updateModUserStatus(env: Env, userId: number, status: -2 | -1 | 0): Promise<void> {
	const written = await confirmedRun(
		env.DB.prepare(`UPDATE users SET status = ${status} WHERE id = ?`).bind(userId),
	);
	if (written.meta.changes > 0) {
		await Promise.all([
			invalidateUserCaches(env, userId),
			invalidateAdminEntityCache(env, "users"),
		]);
	}
}

// ─── PATCH /api/v1/moderation/threads/:id/sticky ─────────────────

export async function setSticky(request: Request, env: Env): Promise<Response> {
	const ctx = await loadModThreadAction(request, env, (body, origin) => {
		if (typeof body.level !== "string" || !Object.hasOwn(STICKY_MAP, body.level)) {
			return errorResponse(
				"INVALID_BODY",
				400,
				{ message: 'level must be "none", "forum", or "global"' },
				origin,
			);
		}
		return undefined;
	});
	if (ctx instanceof Response) return ctx;
	const { origin, threadId, thread, body } = ctx;

	const stickyValue = STICKY_MAP[body.level as string];
	const prevRow = await env.DB.prepare("SELECT sticky, digest FROM threads WHERE id = ?")
		.bind(threadId)
		.first<{ sticky: number; digest: number }>();
	const prevSticky = prevRow?.sticky ?? STICKY_NONE;

	// At most ONE thread can be sticky=global site-wide; demote prior globals to forum-pinned.
	let demotedThreads: { id: number; forum_id: number }[] = [];
	const writes: D1PreparedStatement[] = [];
	if (stickyValue === STICKY_GLOBAL) {
		const existing = await env.DB.prepare(
			`SELECT id, forum_id FROM threads WHERE sticky = ${STICKY_GLOBAL} AND id != ?`,
		)
			.bind(threadId)
			.all<{ id: number; forum_id: number }>();
		if (!existing.success) throw new Error("Global thread query failed");
		if (existing.results.length > 0) {
			demotedThreads = existing.results;
			writes.push(
				env.DB.prepare(
					`UPDATE threads SET sticky = ${STICKY_FORUM} WHERE sticky = ${STICKY_GLOBAL} AND id != ?`,
				).bind(threadId),
			);
		}
	}

	if (stickyValue === prevSticky && demotedThreads.length === 0) {
		return jsonResponse({ id: threadId, sticky: stickyValue }, origin);
	}
	const forumIds = [...new Set([thread.forumId, ...demotedThreads.map((row) => row.forum_id)])];
	const restored = prevSticky < 0;
	writes.push(
		env.DB.prepare("UPDATE threads SET sticky = ? WHERE id = ?").bind(stickyValue, threadId),
	);
	if (restored) writes.push(...buildContentRecalcStatements(env, [threadId], forumIds));
	await confirmedBatch(env, writes);

	const invalidations: Promise<unknown>[] = [
		invalidateAdminEntityCache(env, "threads"),
		invalidateThreadReading(env, [threadId], { posts: restored }),
		invalidateThreadReading(
			env,
			demotedThreads.map((row) => row.id),
		),
		invalidateThreadListForForums(env, forumIds),
		...forumIds.map((forumId) => invalidateRecommendedCache(env, forumId)),
	];
	if (restored) {
		invalidations.push(
			invalidateAdminEntityCache(env, "posts"),
			invalidateAdminEntityCache(env, "forums"),
		);
	}
	if ((prevRow?.digest ?? 0) > 0 || demotedThreads.length > 0) {
		invalidations.push(bumpDigestGen(env));
	}
	if (stickyValue === STICKY_GLOBAL || prevSticky === STICKY_GLOBAL) {
		invalidations.push(bumpThreadListGenAll(env));
	}
	await Promise.all(invalidations);

	return jsonResponse({ id: threadId, sticky: stickyValue }, origin);
}

// ─── PATCH /api/v1/moderation/threads/:id/digest ─────────────────

export async function setDigest(request: Request, env: Env): Promise<Response> {
	const ctx = await loadModThreadAction(request, env, (body, origin) => {
		const { level } = body;
		if (typeof level !== "number" || !Number.isInteger(level) || level < 0 || level > 3) {
			return errorResponse("INVALID_BODY", 400, { message: "level must be 0, 1, 2, or 3" }, origin);
		}
		return undefined;
	});
	if (ctx instanceof Response) return ctx;
	const { origin, threadId, thread, body } = ctx;
	const level = body.level as number;

	const written = await confirmedRun(
		env.DB.prepare("UPDATE threads SET digest = ? WHERE id = ?").bind(level, threadId),
	);
	if (written.meta.changes > 0) {
		await Promise.all([
			bumpThreadMetaGen(env, threadId),
			bumpDigestGen(env),
			invalidateRecommendedCache(env, thread.forumId),
			invalidateAdminEntityCache(env, "threads"),
			invalidateAdminEntityCache(env, "users"),
		]);
	}

	return jsonResponse({ id: threadId, digest: level }, origin);
}

// ─── PATCH /api/v1/moderation/threads/:id/close ──────────────────

export async function setClose(request: Request, env: Env): Promise<Response> {
	const ctx = await loadModThreadAction(request, env, (body, origin) => {
		if (typeof body.closed !== "boolean") {
			return errorResponse("INVALID_BODY", 400, { message: "closed must be a boolean" }, origin);
		}
		return undefined;
	});
	if (ctx instanceof Response) return ctx;
	const { origin, threadId, thread, body } = ctx;

	const closedValue = body.closed ? 1 : 0;
	const written = await confirmedRun(
		env.DB.prepare("UPDATE threads SET closed = ? WHERE id = ?").bind(closedValue, threadId),
	);
	if (written.meta.changes > 0) {
		await Promise.all([
			bumpThreadMetaGen(env, threadId),
			invalidateRecommendedCache(env, thread.forumId),
			invalidateAdminEntityCache(env, "threads"),
		]);
	}

	return jsonResponse({ id: threadId, closed: closedValue }, origin);
}

// ─── PATCH /api/v1/moderation/threads/:id/move ───────────────────

export async function moveThread(request: Request, env: Env): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const authResult = await moderationMiddleware(request, env);
	if (authResult instanceof Response) return authResult;

	const id = parsePathSegment(request, 1);
	if (id === null) {
		return errorResponse("INVALID_REQUEST", 400, { message: "Invalid thread ID" }, origin);
	}

	const body = await parseModJsonBody(request, origin);
	if (body instanceof Response) return body;

	const { targetForumId } = body;
	if (typeof targetForumId !== "number" || !Number.isInteger(targetForumId) || targetForumId <= 0) {
		return errorResponse(
			"INVALID_BODY",
			400,
			{ message: "targetForumId must be a positive integer" },
			origin,
		);
	}

	const user = await getUserForPermission(env, authResult.user.userId);
	if (!user) {
		return errorResponse("INTERNAL_ERROR", 500, { message: "Failed to fetch user data" }, origin);
	}
	if (!canMoveThread(user)) {
		return errorResponse(
			"FORBIDDEN",
			403,
			{ message: "Only Admin or SuperMod can move threads" },
			origin,
		);
	}

	const thread = await env.DB.prepare(
		"SELECT id, forum_id, replies, sticky, digest FROM threads WHERE id = ?",
	)
		.bind(id)
		.first<{ id: number; forum_id: number; replies: number; sticky: number; digest: number }>();
	if (!thread) return errorResponse("THREAD_NOT_FOUND", 404, undefined, origin);
	if (thread.forum_id === targetForumId) {
		return jsonResponse({ id, forumId: targetForumId, moved: false }, origin);
	}

	const targetForum = await env.DB.prepare("SELECT id FROM forums WHERE id = ?")
		.bind(targetForumId)
		.first();
	if (!targetForum) {
		return errorResponse("INVALID_BODY", 400, { message: "Target forum not found" }, origin);
	}

	const oldForumId = thread.forum_id;
	const postCount = thread.replies + 1;

	await confirmedBatch(env, [
		env.DB.prepare("UPDATE threads SET forum_id = ? WHERE id = ?").bind(targetForumId, id),
		env.DB.prepare("UPDATE posts SET forum_id = ? WHERE thread_id = ?").bind(targetForumId, id),
		env.DB.prepare("UPDATE forums SET threads = threads - 1, posts = posts - ? WHERE id = ?").bind(
			postCount,
			oldForumId,
		),
		env.DB.prepare("UPDATE forums SET threads = threads + 1, posts = posts + ? WHERE id = ?").bind(
			postCount,
			targetForumId,
		),
		env.DB.prepare("DELETE FROM forum_recommended_threads WHERE thread_id = ?").bind(id),
	]);

	await Promise.all([
		recalcForumMetadata(env, oldForumId),
		recalcForumMetadata(env, targetForumId),
	]);
	const invalidations: Promise<unknown>[] = [
		...["threads", "posts", "forums"].map((resource) => invalidateAdminEntityCache(env, resource)),
		invalidateThreadReading(env, [id], { posts: true }),
		invalidateThreadListForForums(env, [oldForumId, targetForumId]),
		invalidateRecommendedCache(env, oldForumId),
		invalidateRecommendedCache(env, targetForumId),
	];
	if (thread.digest > 0) invalidations.push(bumpDigestGen(env));
	if (thread.sticky === STICKY_GLOBAL) invalidations.push(bumpThreadListGenAll(env));
	await Promise.all(invalidations);

	return jsonResponse({ id, forumId: targetForumId, moved: true }, origin);
}

// ─── DELETE /api/v1/moderation/posts/:id ─────────────────────────

export async function deletePost(request: Request, env: Env): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const authResult = await moderationMiddleware(request, env);
	if (authResult instanceof Response) return authResult;

	const id = parseIdFromPath(request);
	if (id === null) {
		return errorResponse("INVALID_REQUEST", 400, { message: "Invalid post ID" }, origin);
	}

	const post = await env.DB.prepare(
		"SELECT id, thread_id, forum_id, author_id, is_first FROM posts WHERE id = ?",
	)
		.bind(id)
		.first<{
			id: number;
			thread_id: number;
			forum_id: number;
			author_id: number;
			is_first: number;
		}>();
	if (!post) return errorResponse("POST_NOT_FOUND", 404, undefined, origin);
	if (post.is_first === 1) {
		return errorResponse(
			"CANNOT_DELETE_FIRST_POST",
			400,
			{ message: "Cannot delete the first post — delete the thread instead" },
			origin,
		);
	}

	const perm = await loadPermPair(env, authResult.user.userId, post.forum_id, origin);
	if (perm instanceof Response) return perm;

	if (!canDeletePost(perm.user, { id: post.id, authorId: post.author_id }, perm.forum)) {
		return errorResponse(
			"FORBIDDEN",
			403,
			{ message: "No permission to delete this post" },
			origin,
		);
	}

	const thread = await env.DB.prepare("SELECT sticky, digest FROM threads WHERE id = ?")
		.bind(post.thread_id)
		.first<{ sticky: number; digest: number }>();
	await confirmedBatch(env, buildDeletePostStatements(env, [post]));
	const invalidations: Promise<unknown>[] = [
		...["posts", "threads", "forums", "users", "attachments"].map((resource) =>
			invalidateAdminEntityCache(env, resource),
		),
		bumpPostEntityGen(env, id),
		bumpPostAttachmentsGen(env, id),
		invalidateThreadReading(env, [post.thread_id], { posts: true }),
		invalidateForumVolatileV2(env, post.forum_id),
		invalidateRecommendedCache(env, post.forum_id),
	];
	if ((thread?.digest ?? 0) > 0) invalidations.push(bumpDigestGen(env));
	if (thread?.sticky === STICKY_GLOBAL) invalidations.push(bumpThreadListGenAll(env));
	await Promise.all(invalidations);

	return jsonResponse({ deleted: true, id }, origin);
}

// ─── PATCH /api/v1/moderation/threads/:id/highlight ──────────────

/** Format: bits 0-23 = RGB color, bit24 = bold, bit25 = italic, bit26 = underline */
function encodeHighlight(
	color: string | null,
	bold: boolean,
	italic: boolean,
	underline: boolean,
): number {
	if (!color) return 0;
	const hex = color.replace(/^#/, "");
	let rgb: number;
	if (hex.length === 3) {
		rgb = Number.parseInt(hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2], 16);
	} else if (hex.length === 6) {
		rgb = Number.parseInt(hex, 16);
	} else {
		return 0;
	}

	let value = rgb & 0xffffff;
	if (bold) value |= 1 << 24;
	if (italic) value |= 1 << 25;
	if (underline) value |= 1 << 26;
	return value;
}

export async function setHighlight(request: Request, env: Env): Promise<Response> {
	const ctx = await loadModThreadAction(request, env, (body, origin) => {
		const { color } = body;
		if (
			color !== null &&
			color !== undefined &&
			(typeof color !== "string" || !/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(color))
		) {
			return errorResponse(
				"INVALID_BODY",
				400,
				{ message: 'color must be null or a hex color string (e.g. "#ff0000")' },
				origin,
			);
		}
		return undefined;
	});
	if (ctx instanceof Response) return ctx;
	const { origin, threadId: id, thread, body } = ctx;
	const { color, bold = false, italic = false, underline = false } = body;

	const highlightValue = encodeHighlight(
		(color as string | null) ?? null,
		!!bold,
		!!italic,
		!!underline,
	);
	const written = await confirmedRun(
		env.DB.prepare("UPDATE threads SET highlight = ? WHERE id = ?").bind(highlightValue, id),
	);
	if (written.meta.changes > 0) {
		await Promise.all([
			bumpThreadMetaGen(env, id),
			invalidateRecommendedCache(env, thread.forumId),
			invalidateAdminEntityCache(env, "threads"),
		]);
	}

	return jsonResponse({ id, highlight: highlightValue }, origin);
}

// ─── DELETE /api/v1/moderation/threads/:id ───────────────────────

export async function deleteThread(request: Request, env: Env): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const authResult = await moderationMiddleware(request, env);
	if (authResult instanceof Response) return authResult;

	const id = parseIdFromPath(request);
	if (id === null) {
		return errorResponse("INVALID_REQUEST", 400, { message: "Invalid thread ID" }, origin);
	}

	const thread = await env.DB.prepare(
		"SELECT id, forum_id, author_id, replies, digest, sticky FROM threads WHERE id = ?",
	)
		.bind(id)
		.first<{
			id: number;
			forum_id: number;
			author_id: number;
			replies: number;
			digest: number;
			sticky: number;
		}>();
	if (!thread) return errorResponse("THREAD_NOT_FOUND", 404, undefined, origin);

	const perm = await loadPermPair(env, authResult.user.userId, thread.forum_id, origin);
	if (perm instanceof Response) return perm;

	if (!canDeleteThread(perm.user, { authorId: thread.author_id }, perm.forum)) {
		return errorResponse(
			"FORBIDDEN",
			403,
			{ message: "No permission to delete this thread" },
			origin,
		);
	}

	const posts = await env.DB.prepare("SELECT author_id FROM posts WHERE thread_id = ?")
		.bind(id)
		.all<{ author_id: number }>();
	if (!posts.success) throw new Error("Thread deletion author query failed");

	const authorCounts = new Map<number, number>();
	for (const post of posts.results) {
		authorCounts.set(post.author_id, (authorCounts.get(post.author_id) ?? 0) + 1);
	}

	await confirmedBatch(env, [
		...buildDeleteThreadChildStatements(env, [id]),
		env.DB.prepare("DELETE FROM posts WHERE thread_id = ?").bind(id),
		env.DB.prepare("DELETE FROM threads WHERE id = ?").bind(id),
		...buildContentRecalcStatements(env, [], [thread.forum_id]),
		...buildUserCounterDecrementStatements(env, authorCounts),
		...buildUserCounterDecrementStatements(env, new Map([[thread.author_id, 1]]), "threads"),
		...buildUserCounterDecrementStatements(
			env,
			thread.digest > 0 ? new Map([[thread.author_id, 1]]) : new Map(),
			"digest_posts",
		),
	]);

	const tail: Promise<unknown>[] = [
		...["threads", "posts", "forums", "users", "attachments"].map((resource) =>
			invalidateAdminEntityCache(env, resource),
		),
		invalidateThreadReading(env, [id], { posts: true }),
		invalidateForumVolatileV2(env, thread.forum_id),
		invalidateRecommendedCache(env, thread.forum_id),
	];
	if (thread.digest > 0) tail.push(bumpDigestGen(env));
	if (thread.sticky === STICKY_GLOBAL) tail.push(bumpThreadListGenAll(env));
	await Promise.all(tail);

	return jsonResponse({ deleted: true, id }, origin);
}

// ─── PATCH /api/v1/moderation/posts/:id ──────────────────────────

export async function editPost(request: Request, env: Env): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const authResult = await moderationMiddleware(request, env);
	if (authResult instanceof Response) return authResult;

	const id = parseIdFromPath(request);
	if (id === null) {
		return errorResponse("INVALID_REQUEST", 400, { message: "Invalid post ID" }, origin);
	}

	const body = await parseModJsonBody(request, origin);
	if (body instanceof Response) return body;

	const { content } = body;
	if (typeof content !== "string" || content.trim().length === 0) {
		return errorResponse(
			"INVALID_BODY",
			400,
			{ message: "content must be a non-empty string" },
			origin,
		);
	}

	const post = await getPostForPermission(env, id);
	if (!post) return errorResponse("POST_NOT_FOUND", 404, undefined, origin);

	const perm = await loadPermPair(env, authResult.user.userId, post.forumId, origin);
	if (perm instanceof Response) return perm;

	if (!canEditPost(perm.user, { id: post.id, authorId: post.authorId }, perm.forum)) {
		return errorResponse("FORBIDDEN", 403, { message: "No permission to edit this post" }, origin);
	}

	const written = await confirmedRun(
		env.DB.prepare("UPDATE posts SET content = ? WHERE id = ?").bind(content.trim(), id),
	);
	if (written.meta.changes > 0) {
		await Promise.all([bumpPostEntityGen(env, id), invalidateAdminEntityCache(env, "posts")]);
	}

	return jsonResponse({ id, updated: true }, origin);
}

// ═══════════════════════════════════════════════════════════════════
// User Moderation (Admin/SuperMod only)
// ═══════════════════════════════════════════════════════════════════

export async function getUserStatus(request: Request, env: Env): Promise<Response> {
	const ctx = await loadModTargetUser(
		request,
		env,
		"Only Admin or SuperMod can view user status",
		"id, username, status",
	);
	if (ctx instanceof Response) return ctx;
	return jsonResponse(
		{
			userId: ctx.targetUser.id,
			username: ctx.targetUser.username,
			status: ctx.targetUser.status,
		},
		ctx.origin,
	);
}

export async function getUserIpRecords(request: Request, env: Env): Promise<Response> {
	const ctx = await loadModTargetUser(
		request,
		env,
		"Only Admin or SuperMod can view IP records",
		"id, username",
	);
	if (ctx instanceof Response) return ctx;
	return jsonResponse(
		{
			userId: ctx.targetUser.id,
			username: ctx.targetUser.username,
			ipRecords: [],
			message: "IP tracking is not currently enabled in this installation.",
		},
		ctx.origin,
	);
}

export async function muteUser(request: Request, env: Env): Promise<Response> {
	const ctx = await loadModTargetUser(
		request,
		env,
		"Only Admin or SuperMod can mute users",
		"id, username, status, role",
	);
	if (ctx instanceof Response) return ctx;
	const { origin, userId, targetUser } = ctx;

	if (targetUser.role === 1 || targetUser.role === 2) {
		return errorResponse(
			"FORBIDDEN",
			403,
			{ message: "Cannot mute Admin or SuperMod users" },
			origin,
		);
	}

	let body: Record<string, unknown> = {};
	try {
		body = (await request.json()) as Record<string, unknown>;
	} catch {
		// optional body
	}

	await updateModUserStatus(env, userId, -2);
	return jsonResponse(
		{
			muted: true,
			userId: targetUser.id,
			username: targetUser.username,
			duration: body.duration ?? null,
		},
		origin,
	);
}

export async function unmuteUser(request: Request, env: Env): Promise<Response> {
	const ctx = await loadModTargetUser(
		request,
		env,
		"Only Admin or SuperMod can unmute users",
		"id, username, status",
	);
	if (ctx instanceof Response) return ctx;
	const { origin, userId, targetUser } = ctx;

	if (targetUser.status !== -2) {
		return errorResponse(
			"INVALID_REQUEST",
			400,
			{ message: "User is not currently muted" },
			origin,
		);
	}

	await updateModUserStatus(env, userId, 0);
	return jsonResponse(
		{ unmuted: true, userId: targetUser.id, username: targetUser.username },
		origin,
	);
}

export async function banUser(request: Request, env: Env): Promise<Response> {
	const ctx = await loadModTargetUser(
		request,
		env,
		"Only Admin or SuperMod can ban users",
		"id, username, status, role",
	);
	if (ctx instanceof Response) return ctx;
	const { origin, userId, targetUser } = ctx;

	if (targetUser.role === 1 || targetUser.role === 2) {
		return errorResponse(
			"FORBIDDEN",
			403,
			{ message: "Cannot ban Admin or SuperMod users" },
			origin,
		);
	}

	await updateModUserStatus(env, userId, -1);
	return jsonResponse(
		{ banned: true, userId: targetUser.id, username: targetUser.username },
		origin,
	);
}

export async function unbanUser(request: Request, env: Env): Promise<Response> {
	const ctx = await loadModTargetUser(
		request,
		env,
		"Only Admin or SuperMod can unban users",
		"id, username, status",
	);
	if (ctx instanceof Response) return ctx;
	const { origin, userId, targetUser } = ctx;

	if (targetUser.status !== -1) {
		return errorResponse(
			"INVALID_REQUEST",
			400,
			{ message: "User is not currently banned" },
			origin,
		);
	}

	await updateModUserStatus(env, userId, 0);
	return jsonResponse(
		{ unbanned: true, userId: targetUser.id, username: targetUser.username },
		origin,
	);
}

export async function nukeUser(request: Request, env: Env): Promise<Response> {
	const ctx = await loadModTargetUser(
		request,
		env,
		"Only Admin or SuperMod can nuke users",
		"id, username, status, role",
	);
	if (ctx instanceof Response) return ctx;
	const { origin, userId, targetUser } = ctx;

	if (targetUser.status === -99) {
		return errorResponse("ALREADY_PURGED", 409, undefined, origin);
	}
	if (targetUser.role === 1 || targetUser.role === 2) {
		return errorResponse(
			"FORBIDDEN",
			403,
			{ message: "Cannot nuke Admin or SuperMod users" },
			origin,
		);
	}

	const result = await deleteUserContent(env, userId, {
		resetCredits: true,
		deleteOwnAttachments: true,
	});

	const tail: Promise<unknown>[] = [
		invalidateAdminEntityCache(env, "users"),
		invalidateThreadReading(env, result.affectedThreadIds, { posts: true }),
		invalidateThreadListForForums(env, result.affectedForumIds),
		...result.affectedForumIds.map((forumId) => invalidateRecommendedCache(env, forumId)),
	];
	if (result.affectedThreadIds.length > 0) tail.push(invalidateAdminEntityCache(env, "threads"));
	if (result.affectedForumIds.length > 0) tail.push(invalidateAdminEntityCache(env, "forums"));
	if (result.postsDeleted > 0) tail.push(invalidateAdminEntityCache(env, "posts"));
	if (result.postsDeleted > 0 || result.attachmentsDeleted > 0) {
		tail.push(invalidateAdminEntityCache(env, "attachments"));
	}
	if (result.hadDigestThread) tail.push(bumpDigestGen(env));
	if (result.hadGlobalThread) tail.push(bumpThreadListGenAll(env));
	await Promise.all(tail);

	const affectedUsers = [...new Set([userId, ...result.collateralAuthorIds])];
	for (let start = 0; start < affectedUsers.length; start += 50) {
		await Promise.all(
			affectedUsers.slice(start, start + 50).map((id) => invalidateUserCaches(env, id)),
		);
	}
	for (let start = 0; start < result.attachmentPostIds.length; start += 50) {
		await Promise.all(
			result.attachmentPostIds
				.slice(start, start + 50)
				.map((postId) => bumpPostAttachmentsGen(env, postId)),
		);
	}

	return jsonResponse(
		{
			nuked: true,
			userId: targetUser.id,
			username: targetUser.username,
			threadsDeleted: result.threadsDeleted,
			postsDeleted: result.postsDeleted,
			attachmentsDeleted: result.attachmentsDeleted,
		},
		origin,
	);
}
