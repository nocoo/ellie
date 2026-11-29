import type { CFRequest, Env } from "./lib/env";

export type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export interface RouteContext {
	request: CFRequest;
	env: Env;
	ctx: ExecutionContext;
	origin?: string;
	match?: RegExpMatchArray;
}

export type RouteHandler = (c: RouteContext) => Promise<Response>;

export interface StaticRoute {
	method: HttpMethod;
	path: string;
	handle: RouteHandler;
}

export interface RegexRoute {
	method: HttpMethod;
	pattern: RegExp;
	handle: RouteHandler;
}

export const INTERNAL_ROUTES: readonly StaticRoute[] = [
	{
		method: "GET",
		path: "/api/live",
		handle: async ({ request, env }) => (await import("./handlers/live")).live(request, env),
	},
	{
		method: "GET",
		path: "/api/internal/statistics/snapshot",
		handle: async ({ request, env }) =>
			(await import("./handlers/internal/statisticsSnapshot")).statisticsSnapshotHandler(
				request,
				env,
			),
	},
	{
		method: "POST",
		path: "/api/internal/statistics/snapshot",
		handle: async ({ request, env }) =>
			(await import("./handlers/internal/statisticsSnapshot")).statisticsSnapshotHandler(
				request,
				env,
			),
	},
	{
		method: "POST",
		path: "/api/internal/statistics/batch",
		handle: async ({ request, env }) =>
			(await import("./handlers/internal/statisticsBatch")).statisticsBatchHandler(request, env),
	},
];

const INTERNAL_FALLBACKS: Readonly<Record<string, RouteHandler>> = {
	"/api/internal/statistics/snapshot": async ({ request, env }) =>
		(await import("./handlers/internal/statisticsSnapshot")).statisticsSnapshotHandler(
			request,
			env,
		),
	"/api/internal/statistics/batch": async ({ request, env }) =>
		(await import("./handlers/internal/statisticsBatch")).statisticsBatchHandler(request, env),
};

export const API_STATIC_ROUTES: readonly StaticRoute[] = [
	// ── Forums & Home ──────────────────────────────────────────────
	{
		method: "GET",
		path: "/api/v1/forums",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/forum")).list(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/v1/forums/summaries",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/forum")).summaries(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/v1/forums/summary-gates",
		handle: async ({ request, env }) =>
			(await import("./handlers/forum")).summaryGates(request, env),
	},
	{
		method: "POST",
		path: "/api/v1/forums/context",
		handle: async ({ request, env }) =>
			(await import("./handlers/forum-list")).forumListContext(request, env),
	},
	{
		method: "GET",
		path: "/api/v1/threads",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/thread")).list(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/v1/threads/count",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/thread")).count(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/v1/threads/context",
		handle: async ({ request, env }) =>
			(await import("./handlers/thread-context")).threadContext(request, env),
	},
	{
		method: "GET",
		path: "/api/v1/posts",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/post")).list(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/v1/posts/attachments/batch",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/attachment")).batchByPostIds(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/v1/users/search",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/user")).search(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/v1/users/batch",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/user")).batchGet(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/v1/search/threads",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/search")).searchThreads(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/v1/digest",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/digest")).list(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/v1/digest/stats",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/digest")).stats(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/v1/digest/filters",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/digest")).filters(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/v1/stats",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/stats")).stats(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/v1/home/context",
		handle: async ({ request, env }) => (await import("./handlers/home")).homeContext(request, env),
	},
	{
		method: "GET",
		path: "/api/v1/settings",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/settings")).list(request, env, ctx),
	},

	// ── Auth & Cap ─────────────────────────────────────────────────
	{
		method: "POST",
		path: "/api/v1/auth/login",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/auth")).login(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/v1/auth/refresh",
		handle: async ({ request, env }) => (await import("./handlers/auth")).refresh(request, env),
	},
	{
		method: "DELETE",
		path: "/api/v1/auth/logout",
		handle: async ({ request, env }) => (await import("./handlers/auth")).logout(request, env),
	},
	{
		method: "GET",
		path: "/api/v1/auth/me",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/auth")).me(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/v1/auth/register",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/auth")).register(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/v1/auth/check-username",
		handle: async ({ request, env }) =>
			(await import("./handlers/auth")).checkUsername(request, env),
	},
	{
		method: "POST",
		path: "/api/v1/cap/challenge",
		handle: async ({ request, env }) => (await import("./handlers/cap")).challenge(request, env),
	},
	{
		method: "POST",
		path: "/api/v1/cap/redeem",
		handle: async ({ request, env }) => (await import("./handlers/cap")).redeem(request, env),
	},

	// ── Authenticated Forum Writes & Self-Service ──────────────────
	{
		method: "POST",
		path: "/api/v1/threads",
		handle: async ({ request, env }) => (await import("./handlers/thread")).create(request, env),
	},
	{
		method: "POST",
		path: "/api/v1/posts",
		handle: async ({ request, env }) => (await import("./handlers/post")).create(request, env),
	},
	{
		method: "PATCH",
		path: "/api/v1/users/me",
		handle: async ({ request, env }) => (await import("./handlers/me")).updateProfile(request, env),
	},
	{
		method: "POST",
		path: "/api/v1/users/me/password",
		handle: async ({ request, env }) =>
			(await import("./handlers/me")).changePassword(request, env),
	},
	{
		method: "POST",
		path: "/api/v1/users/me/email/request-code",
		handle: async ({ request, env }) =>
			(await import("./handlers/email")).requestCode(request, env),
	},
	{
		method: "POST",
		path: "/api/v1/users/me/email/verify",
		handle: async ({ request, env }) => (await import("./handlers/email")).verifyCode(request, env),
	},
	{
		method: "POST",
		path: "/api/v1/users/me/email/correct",
		handle: async ({ request, env }) =>
			(await import("./handlers/email")).correctPendingEmail(request, env),
	},
	{
		method: "GET",
		path: "/api/v1/messages",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/message")).list(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/v1/messages",
		handle: async ({ request, env }) => (await import("./handlers/message")).create(request, env),
	},
	{
		method: "GET",
		path: "/api/v1/messages/unread-count",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/message")).unreadCount(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/v1/messages/mark-all-read",
		handle: async ({ request, env }) =>
			(await import("./handlers/message")).markAllRead(request, env),
	},
	{
		method: "POST",
		path: "/api/v1/post-comments/batch",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/post-comment")).batchByPostIds(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/v1/post-comments",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/post-comment")).list(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/v1/post-comments",
		handle: async ({ request, env }) =>
			(await import("./handlers/post-comment")).create(request, env),
	},
	{
		method: "POST",
		path: "/api/v1/reports",
		handle: async ({ request, env }) => (await import("./handlers/report")).create(request, env),
	},
	{
		method: "GET",
		path: "/api/v1/posting-permission",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/report")).checkPermission(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/v1/checkin/status",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/checkin")).status(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/v1/checkin",
		handle: async ({ request, env }) => (await import("./handlers/checkin")).perform(request, env),
	},
	{
		method: "POST",
		path: "/api/v1/upload",
		handle: async ({ request, env, ctx, origin }) => {
			const { requireVerifiedEmail } = await import("./middleware/auth");
			const authResult = await requireVerifiedEmail(request, env);
			if (authResult instanceof Response) return authResult;
			return (await import("./lib/upload")).handleUpload(
				request,
				env,
				ctx,
				authResult.user.userId,
				origin,
			);
		},
	},

	// ── Admin Static Routes ────────────────────────────────────────
	{
		method: "POST",
		path: "/api/admin/forums/reorder",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/forum")).reorder(request, env),
	},
	{
		method: "GET",
		path: "/api/admin/forums",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/forum")).list(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/admin/forums",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/forum")).create(request, env),
	},
	{
		method: "POST",
		path: "/api/admin/threads/batch-delete",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/thread")).batchDelete(request, env),
	},
	{
		method: "POST",
		path: "/api/admin/threads/batch-move",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/thread")).batchMove(request, env),
	},
	{
		method: "GET",
		path: "/api/admin/threads",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/thread")).list(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/admin/posts/batch-delete",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/post")).batchDelete(request, env),
	},
	{
		method: "GET",
		path: "/api/admin/posts",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/post")).list(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/users/batch",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/user")).batchFetch(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/admin/users/batch-status",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/user")).batchStatus(request, env),
	},
	{
		method: "POST",
		path: "/api/admin/users/batch-role",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/user")).batchRole(request, env),
	},
	{
		method: "POST",
		path: "/api/admin/users/batch-recalc-counters",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/user")).batchRecalcCounters(request, env),
	},
	{
		method: "GET",
		path: "/api/admin/users/staff",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/user")).listStaff(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/users",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/user")).list(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/admin/statistics/recalc-forums",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/statistics")).recalcForums(request, env),
	},
	{
		method: "POST",
		path: "/api/admin/statistics/recalc-threads",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/statistics")).recalcThreads(request, env),
	},
	{
		method: "POST",
		path: "/api/admin/statistics/recalc-users",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/statistics")).recalcUsers(request, env),
	},
	{
		method: "POST",
		path: "/api/admin/statistics/recalc-post-forums",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/statistics")).recalcPostForumIds(request, env),
	},
	{
		method: "GET",
		path: "/api/admin/analytics/overview",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/analytics")).getOverview(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/analytics/trend",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/analytics")).getTrend(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/analytics/forum-dist",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/analytics")).getForumDist(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/analytics/checkin",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/analytics")).getCheckinTrend(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/analytics/today/logins",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/loginHistory")).getTodayLoginsKpi(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/analytics/today/logins/list",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/loginHistory")).getTodayLoginsList(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/kv/overview",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/kv")).overview(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/admin/kv/snapshot",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/kv")).snapshot(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/kv/list",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/kv")).listFamily(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/kv/get",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/kv")).getKey(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/kv/inspect",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/kv")).inspect(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/admin/kv/rebuild",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/kv")).rebuild(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/admin/kv/delete",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/kv")).deleteEntry(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/kv/operations",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/kv")).operations(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/admin/kv/refresh",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/kv")).refresh(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/kv/metrics",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/kv")).metrics(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/ip-lookup",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/ip-lookup")).lookup(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/admin/attachments/batch-delete",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/attachment")).batchDelete(request, env),
	},
	{
		method: "GET",
		path: "/api/admin/attachments",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/attachment")).list(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/ip-bans/check-ip",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/ipBan")).checkIp(request, env),
	},
	{
		method: "POST",
		path: "/api/admin/ip-bans/batch-delete",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/ipBan")).batchDelete(request, env),
	},
	{
		method: "GET",
		path: "/api/admin/ip-bans",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/ipBan")).list(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/admin/ip-bans",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/ipBan")).create(request, env),
	},
	{
		method: "POST",
		path: "/api/admin/censor-words/test",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/censorWord")).test(request, env),
	},
	{
		method: "POST",
		path: "/api/admin/censor-words/batch-delete",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/censorWord")).batchDelete(request, env),
	},
	{
		method: "GET",
		path: "/api/admin/censor-words",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/censorWord")).list(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/admin/censor-words",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/censorWord")).create(request, env),
	},
	{
		method: "GET",
		path: "/api/admin/stats",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/stats")).handleStats(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/settings",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/settings")).list(request, env, ctx),
	},
	{
		method: "PUT",
		path: "/api/admin/settings",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/settings")).bulkUpdate(request, env),
	},
	{
		method: "GET",
		path: "/api/admin/stats/calibrate",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/statsCalibrate")).handleCalibrateGet(request, env),
	},
	{
		method: "POST",
		path: "/api/admin/stats/calibrate",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/statsCalibrate")).handleCalibratePost(request, env),
	},
	{
		method: "POST",
		path: "/api/admin/reports/batch-delete",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/report")).batchDelete(request, env),
	},
	{
		method: "GET",
		path: "/api/admin/reports",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/report")).list(request, env, ctx),
	},
	{
		method: "GET",
		path: "/api/admin/admin-logs",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/adminLog")).list(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/admin/announcements/batch-delete",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/announcement")).batchDelete(request, env),
	},
	{
		method: "GET",
		path: "/api/admin/announcements",
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/announcement")).list(request, env, ctx),
	},
	{
		method: "POST",
		path: "/api/admin/announcements",
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/announcement")).create(request, env),
	},
];

// Specific suffix regexes are ordered before bare /:id regexes.
export const API_REGEX_ROUTES: readonly RegexRoute[] = [
	{
		method: "GET",
		pattern: /^\/api\/v1\/forums\/\d+\/ancestors$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/forum")).getAncestors(request, env, ctx),
	},
	{
		method: "GET",
		pattern: /^\/api\/v1\/forums\/\d+\/thread-types$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/forum")).getThreadTypes(request, env, ctx),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/v1\/forums\/\d+\/announcement$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/forum")).setAnnouncement(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/v1\/forums\/\d+\/recommended-threads$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/recommended")).listRecommendedThreads(request, env, ctx),
	},
	{
		method: "GET",
		pattern: /^\/api\/v1\/forums\/\d+$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/forum")).getById(request, env, ctx),
	},
	{
		method: "GET",
		pattern: /^\/api\/v1\/threads\/\d+$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/thread")).getById(request, env, ctx),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/v1\/threads\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/thread-edit")).editThreadSubject(request, env),
	},
	{
		method: "POST",
		pattern: /^\/api\/v1\/posts\/\d+\/rate$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/post-rating")).create(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/v1\/posts\/\d+\/ratings$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/post-rating")).listByPost(request, env, ctx),
	},
	{
		method: "POST",
		pattern: /^\/api\/v1\/posts\/\d+\/ratings\/\d+\/revoke$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/post-rating")).revoke(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/v1\/posts\/\d+\/attachments$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/attachment")).listByPost(request, env, ctx),
	},
	{
		method: "GET",
		pattern: /^\/api\/v1\/posts\/\d+$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/post")).getById(request, env, ctx),
	},
	{
		method: "GET",
		pattern: /^\/api\/v1\/users\/\d+\/threads$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/user")).listThreads(request, env, ctx),
	},
	{
		method: "GET",
		pattern: /^\/api\/v1\/users\/\d+\/posts$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/user")).listPosts(request, env, ctx),
	},
	{
		method: "GET",
		pattern: /^\/api\/v1\/users\/\d+\/digest$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/user")).listDigest(request, env, ctx),
	},
	{
		method: "GET",
		pattern: /^\/api\/v1\/users\/\d+$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/user")).getById(request, env, ctx),
	},
	{
		method: "GET",
		pattern: /^\/api\/v1\/messages\/\d+$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/message")).getById(request, env, ctx),
	},
	{
		method: "DELETE",
		pattern: /^\/api\/v1\/messages\/\d+$/,
		handle: async ({ request, env }) => (await import("./handlers/message")).remove(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/v1\/post-images\/(.+)$/,
		handle: async ({ match, env, origin }) =>
			(await import("./lib/postImage")).handleGetPostImage(match?.[1] ?? "", env, origin),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/v1\/moderation\/threads\/\d+\/sticky$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/moderation")).setSticky(request, env),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/v1\/moderation\/threads\/\d+\/digest$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/moderation")).setDigest(request, env),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/v1\/moderation\/threads\/\d+\/close$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/moderation")).setClose(request, env),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/v1\/moderation\/threads\/\d+\/move$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/moderation")).moveThread(request, env),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/v1\/moderation\/threads\/\d+\/highlight$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/moderation")).setHighlight(request, env),
	},
	{
		method: "POST",
		pattern: /^\/api\/v1\/moderation\/threads\/\d+\/recommend$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/recommended")).addRecommend(request, env),
	},
	{
		method: "DELETE",
		pattern: /^\/api\/v1\/moderation\/threads\/\d+\/recommend$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/recommended")).removeRecommend(request, env),
	},
	{
		method: "DELETE",
		pattern: /^\/api\/v1\/moderation\/threads\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/moderation")).deleteThread(request, env),
	},
	{
		method: "DELETE",
		pattern: /^\/api\/v1\/moderation\/posts\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/moderation")).deletePost(request, env),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/v1\/moderation\/posts\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/moderation")).editPost(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/v1\/moderation\/users\/\d+\/status$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/moderation")).getUserStatus(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/v1\/moderation\/users\/\d+\/ip-records$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/moderation")).getUserIpRecords(request, env),
	},
	{
		method: "POST",
		pattern: /^\/api\/v1\/moderation\/users\/\d+\/mute$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/moderation")).muteUser(request, env),
	},
	{
		method: "POST",
		pattern: /^\/api\/v1\/moderation\/users\/\d+\/unmute$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/moderation")).unmuteUser(request, env),
	},
	{
		method: "POST",
		pattern: /^\/api\/v1\/moderation\/users\/\d+\/ban$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/moderation")).banUser(request, env),
	},
	{
		method: "POST",
		pattern: /^\/api\/v1\/moderation\/users\/\d+\/unban$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/moderation")).unbanUser(request, env),
	},
	{
		method: "POST",
		pattern: /^\/api\/v1\/moderation\/users\/\d+\/nuke$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/moderation")).nukeUser(request, env),
	},
	{
		method: "DELETE",
		pattern: /^\/api\/v1\/me\/posts\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/user-content")).deleteMyPost(request, env),
	},
	{
		method: "DELETE",
		pattern: /^\/api\/v1\/me\/threads\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/user-content")).deleteMyThread(request, env),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/v1\/me\/posts\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/user-content")).editMyPost(request, env),
	},

	// ── Admin Regex Routes ─────────────────────────────────────────
	{
		method: "GET",
		pattern: /^\/api\/admin\/forums\/\d+\/thread-types$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/forumThreadType")).list(request, env, ctx),
	},
	{
		method: "POST",
		pattern: /^\/api\/admin\/forums\/\d+\/thread-types$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/forumThreadType")).create(request, env),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/admin\/forums\/\d+\/thread-types\/reorder$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/forumThreadType")).reorder(request, env),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/admin\/forums\/\d+\/thread-types-config$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/forumThreadType")).updateConfig(request, env),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/admin\/forum-thread-types\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/forumThreadType")).update(request, env),
	},
	{
		method: "DELETE",
		pattern: /^\/api\/admin\/forum-thread-types\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/forumThreadType")).remove(request, env),
	},
	{
		method: "POST",
		pattern: /^\/api\/admin\/forums\/\d+\/merge$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/forum")).merge(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/admin\/forums\/\d+$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/forum")).getById(request, env, ctx),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/admin\/forums\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/forum")).update(request, env),
	},
	{
		method: "DELETE",
		pattern: /^\/api\/admin\/forums\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/forum")).remove(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/admin\/threads\/\d+$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/thread")).getById(request, env, ctx),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/admin\/threads\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/thread")).update(request, env),
	},
	{
		method: "DELETE",
		pattern: /^\/api\/admin\/threads\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/thread")).remove(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/admin\/posts\/\d+$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/post")).getById(request, env, ctx),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/admin\/posts\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/post")).update(request, env),
	},
	{
		method: "DELETE",
		pattern: /^\/api\/admin\/posts\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/post")).remove(request, env),
	},
	{
		method: "POST",
		pattern: /^\/api\/admin\/users\/\d+\/ban$/,
		handle: async ({ request, env }) => (await import("./handlers/admin/user")).ban(request, env),
	},
	{
		method: "POST",
		pattern: /^\/api\/admin\/users\/\d+\/unban$/,
		handle: async ({ request, env }) => (await import("./handlers/admin/user")).unban(request, env),
	},
	{
		method: "POST",
		pattern: /^\/api\/admin\/users\/\d+\/nuke$/,
		handle: async ({ request, env }) => (await import("./handlers/admin/user")).nuke(request, env),
	},
	{
		method: "POST",
		pattern: /^\/api\/admin\/users\/\d+\/purge$/,
		handle: async ({ request, env }) => (await import("./handlers/admin/user")).purge(request, env),
	},
	{
		method: "POST",
		pattern: /^\/api\/admin\/users\/\d+\/recalc-counters$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/user")).recalcCounters(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/admin\/users\/\d+\/checkins$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/checkin")).getUserCheckins(request, env, ctx),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/admin\/users\/\d+\/checkins\/streak$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/checkin")).setStreak(request, env),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/admin\/users\/\d+\/checkins\/[^/]+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/checkin")).setCheckinDay(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/admin\/users\/\d+$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/user")).getById(request, env, ctx),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/admin\/users\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/user")).update(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/admin\/statistics\/job\/[a-z-]+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/statistics")).getStatsJob(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/admin\/attachments\/\d+$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/attachment")).getById(request, env, ctx),
	},
	{
		method: "DELETE",
		pattern: /^\/api\/admin\/attachments\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/attachment")).remove(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/admin\/ip-bans\/\d+$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/ipBan")).getById(request, env, ctx),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/admin\/ip-bans\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/ipBan")).update(request, env),
	},
	{
		method: "DELETE",
		pattern: /^\/api\/admin\/ip-bans\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/ipBan")).remove(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/admin\/censor-words\/\d+$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/censorWord")).getById(request, env, ctx),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/admin\/censor-words\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/censorWord")).update(request, env),
	},
	{
		method: "DELETE",
		pattern: /^\/api\/admin\/censor-words\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/censorWord")).remove(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/admin\/reports\/\d+$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/report")).getById(request, env, ctx),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/admin\/reports\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/report")).update(request, env),
	},
	{
		method: "GET",
		pattern: /^\/api\/admin\/admin-logs\/\d+$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/adminLog")).getById(request, env, ctx),
	},
	{
		method: "GET",
		pattern: /^\/api\/admin\/announcements\/\d+$/,
		handle: async ({ request, env, ctx }) =>
			(await import("./handlers/admin/announcement")).getById(request, env, ctx),
	},
	{
		method: "PATCH",
		pattern: /^\/api\/admin\/announcements\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/announcement")).update(request, env),
	},
	{
		method: "DELETE",
		pattern: /^\/api\/admin\/announcements\/\d+$/,
		handle: async ({ request, env }) =>
			(await import("./handlers/admin/announcement")).remove(request, env),
	},
];

function indexStaticRoutes(routes: readonly StaticRoute[]): Map<string, Map<string, RouteHandler>> {
	const map = new Map<string, Map<string, RouteHandler>>();
	for (const r of routes) {
		let methods = map.get(r.path);
		if (!methods) {
			methods = new Map();
			map.set(r.path, methods);
		}
		methods.set(r.method, r.handle);
	}
	return map;
}

const INTERNAL_MAP = indexStaticRoutes(INTERNAL_ROUTES);
const API_STATIC_MAP = indexStaticRoutes(API_STATIC_ROUTES);

export function matchInternalRoute(path: string, method: string): RouteHandler | null {
	const exact = INTERNAL_MAP.get(path)?.get(method);
	if (exact) return exact;
	return INTERNAL_FALLBACKS[path] ?? null;
}

export function matchApiRoute(
	path: string,
	method: string,
): { handle: RouteHandler; match?: RegExpMatchArray } | null {
	const exact = API_STATIC_MAP.get(path)?.get(method);
	if (exact) return { handle: exact };

	for (const r of API_REGEX_ROUTES) {
		if (r.method !== method) continue;
		const match = path.match(r.pattern);
		if (match) return { handle: r.handle, match };
	}
	return null;
}
