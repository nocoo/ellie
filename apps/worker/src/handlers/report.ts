import type { ForumVisibility, VisibilityContext } from "@ellie/types";
import { canViewForumVisibility } from "@ellie/types";
import { getPrivateData, type PostingPreview } from "../lib/cache/private-read";
import { readCapToken } from "../lib/cap";
import { requireCapToken } from "../lib/cap-gate";
import type { Env } from "../lib/env";
import { checkPostingPermission } from "../lib/postingPermission";
import { jsonResponse } from "../lib/response";
import { withAuthVerified, withVerifiedEmail } from "../lib/routeHelpers";
import { isForumActive, POST_VISIBLE, THREAD_VISIBLE } from "../lib/visibility";
import { corsHeaders } from "../middleware/cors";
import { errorResponse } from "../middleware/error";

export const REPORT_REASONS = [
	"垃圾广告",
	"违规内容",
	"人身攻击",
	"虚假信息",
	"侵权内容",
	"其他",
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_TYPES = ["thread", "post", "user"] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

const DUPLICATE_REPORT_WINDOW = 24 * 60 * 60;

interface ResolveOk {
	ok: true;
	authorId: number;
}
interface ResolveFail {
	ok: false;
}
type ResolveResult = ResolveOk | ResolveFail;

async function resolveReportTarget(
	env: Env,
	type: ReportType,
	targetId: number,
	visCtx: VisibilityContext,
): Promise<ResolveResult> {
	if (type === "post") {
		const post = await env.DB.prepare(
			`SELECT id, thread_id, author_id FROM posts WHERE id = ? AND ${POST_VISIBLE}`,
		)
			.bind(targetId)
			.first<{ id: number; thread_id: number; author_id: number }>();
		if (!post) return { ok: false };

		const thread = await env.DB.prepare(
			`SELECT forum_id FROM threads WHERE id = ? AND ${THREAD_VISIBLE}`,
		)
			.bind(post.thread_id)
			.first<{ forum_id: number }>();
		if (!thread) return { ok: false };

		const forum = await env.DB.prepare("SELECT status, visibility FROM forums WHERE id = ?")
			.bind(thread.forum_id)
			.first<{ status: number; visibility: string }>();
		if (!isForumActive(forum)) return { ok: false };
		if (!canViewForumVisibility(forum.visibility as ForumVisibility, visCtx)) {
			return { ok: false };
		}
		return { ok: true, authorId: post.author_id };
	}

	if (type === "thread") {
		const thread = await env.DB.prepare(
			`SELECT id, forum_id, author_id FROM threads WHERE id = ? AND ${THREAD_VISIBLE}`,
		)
			.bind(targetId)
			.first<{ id: number; forum_id: number; author_id: number }>();
		if (!thread) return { ok: false };

		const forum = await env.DB.prepare("SELECT status, visibility FROM forums WHERE id = ?")
			.bind(thread.forum_id)
			.first<{ status: number; visibility: string }>();
		if (!isForumActive(forum)) return { ok: false };
		if (!canViewForumVisibility(forum.visibility as ForumVisibility, visCtx)) {
			return { ok: false };
		}
		return { ok: true, authorId: thread.author_id };
	}

	const target = await env.DB.prepare("SELECT id, status FROM users WHERE id = ?")
		.bind(targetId)
		.first<{ id: number; status: number }>();
	if (!target) return { ok: false };
	// Tombstoned users cannot be reported.
	if (target.status === -99) return { ok: false };
	return { ok: true, authorId: target.id };
}

export const create = withVerifiedEmail(async (request, env, user) => {
	const origin = request.headers.get("Origin") ?? undefined;

	let body: Record<string, unknown>;
	try {
		body = (await request.json()) as Record<string, unknown>;
	} catch {
		return errorResponse("INVALID_BODY", 400, { message: "Invalid JSON body" }, origin);
	}

	const { type, targetId, reason } = body;

	if (typeof type !== "string" || !REPORT_TYPES.includes(type as ReportType)) {
		return errorResponse(
			"INVALID_REQUEST",
			400,
			{ message: `type must be one of: ${REPORT_TYPES.join(", ")}` },
			origin,
		);
	}
	const reportType = type as ReportType;

	if (typeof targetId !== "number" || !Number.isInteger(targetId) || targetId <= 0) {
		return errorResponse(
			"INVALID_REQUEST",
			400,
			{ message: "targetId must be a positive integer" },
			origin,
		);
	}

	if (typeof reason !== "string" || !REPORT_REASONS.includes(reason as ReportReason)) {
		return errorResponse(
			"INVALID_REQUEST",
			400,
			{ message: `reason must be one of: ${REPORT_REASONS.join(", ")}` },
			origin,
		);
	}

	const captchaError = await requireCapToken(env, readCapToken(body), origin);
	if (captchaError) return captchaError;

	const permissionResult = await checkPostingPermission(env, user, origin);
	if (!permissionResult.allowed) {
		return permissionResult.error;
	}

	const visCtx: VisibilityContext = {
		isLoggedIn: true,
		role: user.role,
	};
	const resolved = await resolveReportTarget(env, reportType, targetId, visCtx);
	if (!resolved.ok) {
		return errorResponse("TARGET_NOT_FOUND", 404, { message: "Target not found" }, origin);
	}

	if (resolved.authorId === user.userId) {
		return errorResponse(
			"CANNOT_REPORT_SELF",
			400,
			{ message: "You cannot report your own content" },
			origin,
		);
	}

	const now = Math.floor(Date.now() / 1000);
	const windowStart = now - DUPLICATE_REPORT_WINDOW;

	const [existingReport, reporter] = await Promise.all([
		env.DB.prepare(
			"SELECT 1 FROM reports WHERE reporter_id = ? AND type = ? AND target_id = ? AND created_at > ?",
		)
			.bind(user.userId, reportType, targetId, windowStart)
			.first(),
		env.DB.prepare("SELECT username FROM users WHERE id = ?")
			.bind(user.userId)
			.first<{ username: string }>(),
	]);

	if (existingReport) {
		return errorResponse(
			"DUPLICATE_REPORT",
			400,
			{ message: "You have already reported this target within the last 24 hours" },
			origin,
		);
	}

	const reporterName = reporter?.username ?? "";

	const result = await env.DB.prepare(
		`INSERT INTO reports (type, target_id, reporter_id, reporter_name, reason, status, created_at)
		 VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
	)
		.bind(reportType, targetId, user.userId, reporterName, reason, now)
		.run();

	const reportId = result.meta.last_row_id;

	return jsonResponse(
		{
			id: reportId,
			type: reportType,
			targetId,
			reason,
			createdAt: now,
		},
		origin,
		undefined,
		201,
	);
});

function actionToContentType(action: string | null): "thread" | "reply" | "message" {
	switch (action) {
		case "thread":
			return "thread";
		case "reply":
		case "comment":
			return "reply";
		default:
			return "message";
	}
}

export const checkPermission = withAuthVerified(async (request, env, user, ctx) => {
	const action = actionToContentType(new URL(request.url).searchParams.get("action"));
	const value = await getPrivateData<PostingPreview>(env, ctx, {
		family: "user:posting-preview",
		params: { userId: user.userId, action },
		scope: `user:${user.userId}`,
	});
	return jsonResponse(value, request.headers.get("Origin") ?? undefined);
});

export function optionsReports(request: Request): Response {
	const origin = request.headers.get("Origin") ?? undefined;
	return new Response(null, {
		status: 204,
		headers: corsHeaders(origin),
	});
}

export function optionsPostingPermission(request: Request): Response {
	const origin = request.headers.get("Origin") ?? undefined;
	return new Response(null, {
		status: 204,
		headers: corsHeaders(origin),
	});
}
