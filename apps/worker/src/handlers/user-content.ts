import {
	bumpDigestGen,
	bumpPostAttachmentsGen,
	bumpPostEntityGen,
	bumpPostListGen,
	bumpThreadMetaGen,
	invalidateForumVolatileV2,
} from "../lib/cache/invalidate";
import {
	buildDeletePostChildStatements,
	buildDeleteThreadChildStatements,
} from "../lib/contentDelete";
import { confirmedBatch, confirmedRun } from "../lib/d1-write";
import type { Env } from "../lib/env";
import { parseIdFromPath } from "../lib/parseId";
import { recalcForumMetadata, recalcThreadMetadata } from "../lib/recalcMetadata";
import { jsonResponse } from "../lib/response";
import { commitPendingPostImages, validatePostImagesForUser } from "../lib/upload-objects";
import {
	batchDecrementUserPosts,
	decrementUserPosts,
	decrementUserThreads,
} from "../lib/userCounters";
import { requireVerifiedEmail } from "../middleware/auth";
import { errorResponse } from "../middleware/error";
import { invalidateRecommendedCache } from "./recommended";

export async function deleteMyPost(request: Request, env: Env): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const authResult = await requireVerifiedEmail(request, env);
	if (authResult instanceof Response) return authResult;

	const { user } = authResult;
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

	if (!post) {
		return errorResponse("POST_NOT_FOUND", 404, undefined, origin);
	}

	if (post.author_id !== user.userId) {
		return errorResponse(
			"FORBIDDEN",
			403,
			{ message: "You can only delete your own posts" },
			origin,
		);
	}

	// Cannot delete the first post — must delete the thread instead
	if (post.is_first === 1) {
		return errorResponse(
			"CANNOT_DELETE_FIRST_POST",
			400,
			{ message: "Cannot delete the first post — delete the thread instead" },
			origin,
		);
	}

	await confirmedBatch(env, [
		...buildDeletePostChildStatements(env, [id]),
		env.DB.prepare("DELETE FROM posts WHERE id = ?").bind(id),
		env.DB.prepare("UPDATE threads SET replies = replies - 1 WHERE id = ?").bind(post.thread_id),
		env.DB.prepare("UPDATE forums SET posts = posts - 1 WHERE id = ?").bind(post.forum_id),
	]);

	await decrementUserPosts(env, user.userId);

	await recalcThreadMetadata(env, post.thread_id);
	await recalcForumMetadata(env, post.forum_id);
	await Promise.all([
		invalidateForumVolatileV2(env, post.forum_id),
		bumpPostEntityGen(env, id),
		bumpPostAttachmentsGen(env, id),
		bumpPostListGen(env, post.thread_id),
		bumpThreadMetaGen(env, post.thread_id),
	]);

	return jsonResponse({ deleted: true, id }, origin);
}

export async function deleteMyThread(request: Request, env: Env): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const authResult = await requireVerifiedEmail(request, env);
	if (authResult instanceof Response) return authResult;

	const { user } = authResult;
	const id = parseIdFromPath(request);
	if (id === null) {
		return errorResponse("INVALID_REQUEST", 400, { message: "Invalid thread ID" }, origin);
	}

	const thread = await env.DB.prepare(
		"SELECT id, forum_id, author_id, replies FROM threads WHERE id = ?",
	)
		.bind(id)
		.first<{ id: number; forum_id: number; author_id: number; replies: number }>();

	if (!thread) {
		return errorResponse("THREAD_NOT_FOUND", 404, undefined, origin);
	}

	if (thread.author_id !== user.userId) {
		return errorResponse(
			"FORBIDDEN",
			403,
			{ message: "You can only delete your own threads" },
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

	const totalPosts = thread.replies + 1;

	await confirmedBatch(env, [
		...buildDeleteThreadChildStatements(env, [id]),
		env.DB.prepare("DELETE FROM posts WHERE thread_id = ?").bind(id),
		env.DB.prepare("DELETE FROM threads WHERE id = ?").bind(id),
		env.DB.prepare("UPDATE forums SET threads = threads - 1, posts = posts - ? WHERE id = ?").bind(
			totalPosts,
			thread.forum_id,
		),
	]);

	await decrementUserThreads(env, thread.author_id);
	await batchDecrementUserPosts(env, authorCounts);

	await recalcForumMetadata(env, thread.forum_id);
	await Promise.all([
		invalidateForumVolatileV2(env, thread.forum_id),
		invalidateRecommendedCache(env, thread.forum_id),
		bumpThreadMetaGen(env, id),
		bumpPostListGen(env, id),
		bumpDigestGen(env),
	]);

	return jsonResponse({ deleted: true, id }, origin);
}

export async function editMyPost(request: Request, env: Env): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const authResult = await requireVerifiedEmail(request, env);
	if (authResult instanceof Response) return authResult;

	const { user } = authResult;
	const id = parseIdFromPath(request);
	if (id === null) {
		return errorResponse("INVALID_REQUEST", 400, { message: "Invalid post ID" }, origin);
	}

	let body: Record<string, unknown>;
	try {
		body = (await request.json()) as Record<string, unknown>;
	} catch {
		return errorResponse("INVALID_BODY", 400, { message: "Invalid JSON body" }, origin);
	}

	const { content } = body;
	if (typeof content !== "string" || content.trim().length === 0) {
		return errorResponse(
			"INVALID_BODY",
			400,
			{ message: "content must be a non-empty string" },
			origin,
		);
	}

	const post = await env.DB.prepare("SELECT id, author_id FROM posts WHERE id = ?")
		.bind(id)
		.first<{ id: number; author_id: number }>();

	if (!post) {
		return errorResponse("POST_NOT_FOUND", 404, undefined, origin);
	}

	if (post.author_id !== user.userId) {
		return errorResponse("FORBIDDEN", 403, { message: "You can only edit your own posts" }, origin);
	}

	const trimmedContent = content.trim();
	const now = Math.floor(Date.now() / 1000);
	const imageCheck = await validatePostImagesForUser(env, trimmedContent, user.userId, now);
	if (!imageCheck.ok) {
		return errorResponse(imageCheck.code, imageCheck.status, undefined, origin);
	}

	await confirmedRun(
		env.DB.prepare("UPDATE posts SET content = ? WHERE id = ?").bind(trimmedContent, id),
	);
	await commitPendingPostImages(env, imageCheck.pendingKeys, user.userId, "post", id, now);
	await bumpPostEntityGen(env, id);

	return jsonResponse({ id, updated: true }, origin);
}
