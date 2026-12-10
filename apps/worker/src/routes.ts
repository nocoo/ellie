import * as adminAdminLog from "./handlers/admin/adminLog";
import * as adminAnalytics from "./handlers/admin/analytics";
import * as adminAnnouncement from "./handlers/admin/announcement";
import * as adminAttachment from "./handlers/admin/attachment";
import * as adminCensorWord from "./handlers/admin/censorWord";
import * as adminCheckin from "./handlers/admin/checkin";
import * as adminForum from "./handlers/admin/forum";
import * as adminForumThreadType from "./handlers/admin/forumThreadType";
import * as adminIpLookup from "./handlers/admin/ip-lookup";
import * as adminIpBan from "./handlers/admin/ipBan";
import * as adminKv from "./handlers/admin/kv";
import * as adminLoginHistory from "./handlers/admin/loginHistory";
import * as adminPost from "./handlers/admin/post";
import * as adminReport from "./handlers/admin/report";
import * as adminSettings from "./handlers/admin/settings";
import * as adminStatistics from "./handlers/admin/statistics";
import * as adminStats from "./handlers/admin/stats";
import * as adminStatsCalibrate from "./handlers/admin/statsCalibrate";
import * as adminThread from "./handlers/admin/thread";
import * as adminUser from "./handlers/admin/user";
import * as attachment from "./handlers/attachment";
import * as auth from "./handlers/auth";
import * as cap from "./handlers/cap";
import * as checkin from "./handlers/checkin";
import * as digest from "./handlers/digest";
import * as email from "./handlers/email";
import * as forum from "./handlers/forum";
import * as forumList from "./handlers/forum-list";
import * as home from "./handlers/home";
import * as internalStatisticsBatch from "./handlers/internal/statisticsBatch";
import * as internalStatisticsSnapshot from "./handlers/internal/statisticsSnapshot";
import * as live from "./handlers/live";
import * as me from "./handlers/me";
import * as message from "./handlers/message";
import * as moderation from "./handlers/moderation";
import * as post from "./handlers/post";
import * as postComment from "./handlers/post-comment";
import * as postRating from "./handlers/post-rating";
import * as recommended from "./handlers/recommended";
import * as report from "./handlers/report";
import * as search from "./handlers/search";
import * as settings from "./handlers/settings";
import * as stats from "./handlers/stats";
import * as thread from "./handlers/thread";
import * as threadContext from "./handlers/thread-context";
import * as threadEdit from "./handlers/thread-edit";
import * as user from "./handlers/user";
import * as userContent from "./handlers/user-content";
import type { CFRequest, Env } from "./lib/env";
import * as postImage from "./lib/postImage";
import * as upload from "./lib/upload";
import * as authMiddleware from "./middleware/auth";

export type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export interface RouteContext {
	request: CFRequest;
	env: Env;
	ctx: ExecutionContext;
	origin?: string;
	match?: RegExpMatchArray;
}

export type RouteHandler = (c: RouteContext) => Promise<Response>;

type EnvHandler = (request: CFRequest, env: Env) => Promise<Response>;
type CtxHandler = (request: CFRequest, env: Env, ctx: ExecutionContext) => Promise<Response>;

const toEnv =
	(fn: EnvHandler): RouteHandler =>
	({ request, env }) =>
		fn(request, env);

const toCtx =
	(fn: CtxHandler): RouteHandler =>
	({ request, env, ctx }) =>
		fn(request, env, ctx);

const route = (method: HttpMethod, path: string, handle: RouteHandler): StaticRoute => ({
	method,
	path,
	handle,
});

const regex = (method: HttpMethod, pattern: RegExp, handle: RouteHandler): RegexRoute => ({
	method,
	pattern,
	handle,
});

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
	route("GET", "/api/live", toEnv(live.live)),
	route(
		"GET",
		"/api/internal/statistics/snapshot",
		toEnv(internalStatisticsSnapshot.statisticsSnapshotHandler),
	),
	route(
		"POST",
		"/api/internal/statistics/snapshot",
		toEnv(internalStatisticsSnapshot.statisticsSnapshotHandler),
	),
	route(
		"POST",
		"/api/internal/statistics/batch",
		toEnv(internalStatisticsBatch.statisticsBatchHandler),
	),
];

const INTERNAL_FALLBACKS: Readonly<Record<string, RouteHandler>> = {
	"/api/internal/statistics/snapshot": toEnv(internalStatisticsSnapshot.statisticsSnapshotHandler),
	"/api/internal/statistics/batch": toEnv(internalStatisticsBatch.statisticsBatchHandler),
};

export const API_STATIC_ROUTES: readonly StaticRoute[] = [
	// ── Forums & Home ──────────────────────────────────────────────
	route("GET", "/api/v1/forums", toCtx(forum.list)),
	route("GET", "/api/v1/forums/summaries", toCtx(forum.summaries)),
	route("GET", "/api/v1/forums/summary-gates", toEnv(forum.summaryGates)),
	route("POST", "/api/v1/forums/context", toEnv(forumList.forumListContext)),
	route("GET", "/api/v1/threads", toCtx(thread.list)),
	route("GET", "/api/v1/threads/count", toCtx(thread.count)),
	route("POST", "/api/v1/threads/context", toEnv(threadContext.threadContext)),
	route("GET", "/api/v1/posts", toCtx(post.list)),
	route("POST", "/api/v1/posts/attachments/batch", toCtx(attachment.batchByPostIds)),
	route("GET", "/api/v1/users/search", toCtx(user.search)),
	route("GET", "/api/v1/users/batch", toCtx(user.batchGet)),
	route("GET", "/api/v1/search/threads", toCtx(search.searchThreads)),
	route("GET", "/api/v1/digest", toCtx(digest.list)),
	route("GET", "/api/v1/digest/stats", toCtx(digest.stats)),
	route("GET", "/api/v1/digest/filters", toCtx(digest.filters)),
	route("GET", "/api/v1/stats", toCtx(stats.stats)),
	route("POST", "/api/v1/home/context", toEnv(home.homeContext)),
	route("GET", "/api/v1/settings", toCtx(settings.list)),

	// ── Auth & Cap ─────────────────────────────────────────────────
	route("POST", "/api/v1/auth/login", toCtx(auth.login)),
	route("POST", "/api/v1/auth/refresh", toEnv(auth.refresh)),
	route("DELETE", "/api/v1/auth/logout", toEnv(auth.logout)),
	route("GET", "/api/v1/auth/me", toCtx(auth.me)),
	route("POST", "/api/v1/auth/register", toCtx(auth.register)),
	route("GET", "/api/v1/auth/check-username", toEnv(auth.checkUsername)),
	route("POST", "/api/v1/cap/challenge", toEnv(cap.challenge)),
	route("POST", "/api/v1/cap/redeem", toEnv(cap.redeem)),

	// ── Authenticated Forum Writes & Self-Service ──────────────────
	route("POST", "/api/v1/threads", toEnv(thread.create)),
	route("POST", "/api/v1/posts", toEnv(post.create)),
	route("PATCH", "/api/v1/users/me", toEnv(me.updateProfile)),
	route("POST", "/api/v1/users/me/password", toEnv(me.changePassword)),
	route("POST", "/api/v1/users/me/email/request-code", toEnv(email.requestCode)),
	route("POST", "/api/v1/users/me/email/verify", toEnv(email.verifyCode)),
	route("POST", "/api/v1/users/me/email/correct", toEnv(email.correctPendingEmail)),
	route("GET", "/api/v1/messages", toCtx(message.list)),
	route("POST", "/api/v1/messages", toEnv(message.create)),
	route("GET", "/api/v1/messages/unread-count", toCtx(message.unreadCount)),
	route("POST", "/api/v1/messages/mark-all-read", toEnv(message.markAllRead)),
	route("POST", "/api/v1/post-comments/batch", toCtx(postComment.batchByPostIds)),
	route("GET", "/api/v1/post-comments", toCtx(postComment.list)),
	route("POST", "/api/v1/post-comments", toEnv(postComment.create)),
	route("POST", "/api/v1/reports", toEnv(report.create)),
	route("GET", "/api/v1/posting-permission", toCtx(report.checkPermission)),
	route("GET", "/api/v1/checkin/status", toCtx(checkin.status)),
	route("POST", "/api/v1/checkin", toEnv(checkin.perform)),
	route("POST", "/api/v1/upload", async ({ request, env, ctx, origin }) => {
		const authResult = await authMiddleware.requireVerifiedEmail(request, env);
		if (authResult instanceof Response) return authResult;
		return upload.handleUpload(request, env, ctx, authResult.user.userId, origin);
	}),

	// ── Admin Static Routes ────────────────────────────────────────
	route("POST", "/api/admin/forums/reorder", toEnv(adminForum.reorder)),
	route("GET", "/api/admin/forums", toCtx(adminForum.list)),
	route("POST", "/api/admin/forums", toEnv(adminForum.create)),
	route("POST", "/api/admin/threads/batch-delete", toEnv(adminThread.batchDelete)),
	route("POST", "/api/admin/threads/batch-move", toEnv(adminThread.batchMove)),
	route("GET", "/api/admin/threads", toCtx(adminThread.list)),
	route("POST", "/api/admin/posts/batch-delete", toEnv(adminPost.batchDelete)),
	route("GET", "/api/admin/posts", toCtx(adminPost.list)),
	route("GET", "/api/admin/users/batch", toCtx(adminUser.batchFetch)),
	route("POST", "/api/admin/users/batch-status", toEnv(adminUser.batchStatus)),
	route("POST", "/api/admin/users/batch-role", toEnv(adminUser.batchRole)),
	route("POST", "/api/admin/users/batch-recalc-counters", toEnv(adminUser.batchRecalcCounters)),
	route("GET", "/api/admin/users/staff", toCtx(adminUser.listStaff)),
	route("GET", "/api/admin/users", toCtx(adminUser.list)),
	route("POST", "/api/admin/statistics/recalc-forums", toEnv(adminStatistics.recalcForums)),
	route("POST", "/api/admin/statistics/recalc-threads", toEnv(adminStatistics.recalcThreads)),
	route("POST", "/api/admin/statistics/recalc-users", toEnv(adminStatistics.recalcUsers)),
	route(
		"POST",
		"/api/admin/statistics/recalc-post-forums",
		toEnv(adminStatistics.recalcPostForumIds),
	),
	route("GET", "/api/admin/analytics/overview", toCtx(adminAnalytics.getOverview)),
	route("GET", "/api/admin/analytics/trend", toCtx(adminAnalytics.getTrend)),
	route("GET", "/api/admin/analytics/forum-dist", toCtx(adminAnalytics.getForumDist)),
	route("GET", "/api/admin/analytics/checkin", toCtx(adminAnalytics.getCheckinTrend)),
	route("GET", "/api/admin/analytics/today/logins", toCtx(adminLoginHistory.getTodayLoginsKpi)),
	route(
		"GET",
		"/api/admin/analytics/today/logins/list",
		toCtx(adminLoginHistory.getTodayLoginsList),
	),
	route("GET", "/api/admin/kv/overview", toCtx(adminKv.overview)),
	route("POST", "/api/admin/kv/snapshot", toCtx(adminKv.snapshot)),
	route("POST", "/api/admin/kv/delete", toCtx(adminKv.deleteEntry)),
	route("POST", "/api/admin/kv/refresh", toCtx(adminKv.refresh)),
	route("GET", "/api/admin/ip-lookup", toCtx(adminIpLookup.lookup)),
	route("POST", "/api/admin/attachments/batch-delete", toEnv(adminAttachment.batchDelete)),
	route("GET", "/api/admin/attachments", toCtx(adminAttachment.list)),
	route("GET", "/api/admin/ip-bans/check-ip", toEnv(adminIpBan.checkIp)),
	route("POST", "/api/admin/ip-bans/batch-delete", toEnv(adminIpBan.batchDelete)),
	route("GET", "/api/admin/ip-bans", toCtx(adminIpBan.list)),
	route("POST", "/api/admin/ip-bans", toEnv(adminIpBan.create)),
	route("POST", "/api/admin/censor-words/test", toEnv(adminCensorWord.test)),
	route("POST", "/api/admin/censor-words/batch-delete", toEnv(adminCensorWord.batchDelete)),
	route("GET", "/api/admin/censor-words", toCtx(adminCensorWord.list)),
	route("POST", "/api/admin/censor-words", toEnv(adminCensorWord.create)),
	route("GET", "/api/admin/stats", toCtx(adminStats.handleStats)),
	route("GET", "/api/admin/settings", toCtx(adminSettings.list)),
	route("PUT", "/api/admin/settings", toEnv(adminSettings.bulkUpdate)),
	route("GET", "/api/admin/stats/calibrate", toEnv(adminStatsCalibrate.handleCalibrateGet)),
	route("POST", "/api/admin/stats/calibrate", toEnv(adminStatsCalibrate.handleCalibratePost)),
	route("POST", "/api/admin/reports/batch-delete", toEnv(adminReport.batchDelete)),
	route("GET", "/api/admin/reports", toCtx(adminReport.list)),
	route("GET", "/api/admin/admin-logs", toCtx(adminAdminLog.list)),
	route("POST", "/api/admin/announcements/batch-delete", toEnv(adminAnnouncement.batchDelete)),
	route("GET", "/api/admin/announcements", toCtx(adminAnnouncement.list)),
	route("POST", "/api/admin/announcements", toEnv(adminAnnouncement.create)),
];

// Specific suffix regexes are ordered before bare /:id regexes.
export const API_REGEX_ROUTES: readonly RegexRoute[] = [
	regex("GET", /^\/api\/v1\/forums\/\d+\/ancestors$/, toCtx(forum.getAncestors)),
	regex("GET", /^\/api\/v1\/forums\/\d+\/thread-types$/, toCtx(forum.getThreadTypes)),
	regex("PATCH", /^\/api\/v1\/forums\/\d+\/announcement$/, toEnv(forum.setAnnouncement)),
	regex(
		"GET",
		/^\/api\/v1\/forums\/\d+\/recommended-threads$/,
		toCtx(recommended.listRecommendedThreads),
	),
	regex("GET", /^\/api\/v1\/forums\/\d+$/, toCtx(forum.getById)),
	regex("GET", /^\/api\/v1\/threads\/\d+$/, toCtx(thread.getById)),
	regex("PATCH", /^\/api\/v1\/threads\/\d+$/, toEnv(threadEdit.editThreadSubject)),
	regex("POST", /^\/api\/v1\/posts\/\d+\/rate$/, toEnv(postRating.create)),
	regex("GET", /^\/api\/v1\/posts\/\d+\/ratings$/, toCtx(postRating.listByPost)),
	regex("POST", /^\/api\/v1\/posts\/\d+\/ratings\/\d+\/revoke$/, toEnv(postRating.revoke)),
	regex("GET", /^\/api\/v1\/posts\/\d+\/attachments$/, toCtx(attachment.listByPost)),
	regex("GET", /^\/api\/v1\/posts\/\d+\/locate$/, toCtx(post.locate)),
	regex("GET", /^\/api\/v1\/posts\/\d+$/, toCtx(post.getById)),
	regex("GET", /^\/api\/v1\/users\/\d+\/threads$/, toCtx(user.listThreads)),
	regex("GET", /^\/api\/v1\/users\/\d+\/posts$/, toCtx(user.listPosts)),
	regex("GET", /^\/api\/v1\/users\/\d+\/digest$/, toCtx(user.listDigest)),
	regex("GET", /^\/api\/v1\/users\/\d+$/, toCtx(user.getById)),
	regex("GET", /^\/api\/v1\/messages\/\d+$/, toCtx(message.getById)),
	regex("DELETE", /^\/api\/v1\/messages\/\d+$/, toEnv(message.remove)),
	regex("GET", /^\/api\/v1\/post-images\/(.+)$/, ({ env, origin, match }) =>
		postImage.handleGetPostImage(match?.[1] ?? "", env, origin),
	),
	regex("PATCH", /^\/api\/v1\/moderation\/threads\/\d+\/sticky$/, toEnv(moderation.setSticky)),
	regex("PATCH", /^\/api\/v1\/moderation\/threads\/\d+\/digest$/, toEnv(moderation.setDigest)),
	regex("PATCH", /^\/api\/v1\/moderation\/threads\/\d+\/close$/, toEnv(moderation.setClose)),
	regex("PATCH", /^\/api\/v1\/moderation\/threads\/\d+\/move$/, toEnv(moderation.moveThread)),
	regex(
		"PATCH",
		/^\/api\/v1\/moderation\/threads\/\d+\/highlight$/,
		toEnv(moderation.setHighlight),
	),
	regex(
		"POST",
		/^\/api\/v1\/moderation\/threads\/\d+\/recommend$/,
		toEnv(recommended.addRecommend),
	),
	regex(
		"DELETE",
		/^\/api\/v1\/moderation\/threads\/\d+\/recommend$/,
		toEnv(recommended.removeRecommend),
	),
	regex("DELETE", /^\/api\/v1\/moderation\/threads\/\d+$/, toEnv(moderation.deleteThread)),
	regex("DELETE", /^\/api\/v1\/moderation\/posts\/\d+$/, toEnv(moderation.deletePost)),
	regex("PATCH", /^\/api\/v1\/moderation\/posts\/\d+$/, toEnv(moderation.editPost)),
	regex("GET", /^\/api\/v1\/moderation\/users\/\d+\/status$/, toEnv(moderation.getUserStatus)),
	regex(
		"GET",
		/^\/api\/v1\/moderation\/users\/\d+\/ip-records$/,
		toEnv(moderation.getUserIpRecords),
	),
	regex("POST", /^\/api\/v1\/moderation\/users\/\d+\/mute$/, toEnv(moderation.muteUser)),
	regex("POST", /^\/api\/v1\/moderation\/users\/\d+\/unmute$/, toEnv(moderation.unmuteUser)),
	regex("POST", /^\/api\/v1\/moderation\/users\/\d+\/ban$/, toEnv(moderation.banUser)),
	regex("POST", /^\/api\/v1\/moderation\/users\/\d+\/unban$/, toEnv(moderation.unbanUser)),
	regex("POST", /^\/api\/v1\/moderation\/users\/\d+\/nuke$/, toEnv(moderation.nukeUser)),
	regex("DELETE", /^\/api\/v1\/me\/posts\/\d+$/, toEnv(userContent.deleteMyPost)),
	regex("DELETE", /^\/api\/v1\/me\/threads\/\d+$/, toEnv(userContent.deleteMyThread)),
	regex("PATCH", /^\/api\/v1\/me\/posts\/\d+$/, toEnv(userContent.editMyPost)),

	// ── Admin Regex Routes ─────────────────────────────────────────
	regex("GET", /^\/api\/admin\/forums\/\d+\/thread-types$/, toCtx(adminForumThreadType.list)),
	regex("POST", /^\/api\/admin\/forums\/\d+\/thread-types$/, toEnv(adminForumThreadType.create)),
	regex(
		"PATCH",
		/^\/api\/admin\/forums\/\d+\/thread-types\/reorder$/,
		toEnv(adminForumThreadType.reorder),
	),
	regex(
		"PATCH",
		/^\/api\/admin\/forums\/\d+\/thread-types-config$/,
		toEnv(adminForumThreadType.updateConfig),
	),
	regex("PATCH", /^\/api\/admin\/forum-thread-types\/\d+$/, toEnv(adminForumThreadType.update)),
	regex("DELETE", /^\/api\/admin\/forum-thread-types\/\d+$/, toEnv(adminForumThreadType.remove)),
	regex("POST", /^\/api\/admin\/forums\/\d+\/merge$/, toEnv(adminForum.merge)),
	regex("GET", /^\/api\/admin\/forums\/\d+$/, toCtx(adminForum.getById)),
	regex("PATCH", /^\/api\/admin\/forums\/\d+$/, toEnv(adminForum.update)),
	regex("DELETE", /^\/api\/admin\/forums\/\d+$/, toEnv(adminForum.remove)),
	regex("GET", /^\/api\/admin\/threads\/\d+$/, toCtx(adminThread.getById)),
	regex("PATCH", /^\/api\/admin\/threads\/\d+$/, toEnv(adminThread.update)),
	regex("DELETE", /^\/api\/admin\/threads\/\d+$/, toEnv(adminThread.remove)),
	regex("GET", /^\/api\/admin\/posts\/\d+$/, toCtx(adminPost.getById)),
	regex("PATCH", /^\/api\/admin\/posts\/\d+$/, toEnv(adminPost.update)),
	regex("DELETE", /^\/api\/admin\/posts\/\d+$/, toEnv(adminPost.remove)),
	regex("POST", /^\/api\/admin\/users\/\d+\/ban$/, toEnv(adminUser.ban)),
	regex("POST", /^\/api\/admin\/users\/\d+\/unban$/, toEnv(adminUser.unban)),
	regex("POST", /^\/api\/admin\/users\/\d+\/nuke$/, toEnv(adminUser.nuke)),
	regex("POST", /^\/api\/admin\/users\/\d+\/purge$/, toEnv(adminUser.purge)),
	regex("POST", /^\/api\/admin\/users\/\d+\/recalc-counters$/, toEnv(adminUser.recalcCounters)),
	regex("GET", /^\/api\/admin\/users\/\d+\/checkins$/, toCtx(adminCheckin.getUserCheckins)),
	regex("PATCH", /^\/api\/admin\/users\/\d+\/checkins\/streak$/, toEnv(adminCheckin.setStreak)),
	regex("PATCH", /^\/api\/admin\/users\/\d+\/checkins\/[^/]+$/, toEnv(adminCheckin.setCheckinDay)),
	regex("GET", /^\/api\/admin\/users\/\d+$/, toCtx(adminUser.getById)),
	regex("PATCH", /^\/api\/admin\/users\/\d+$/, toEnv(adminUser.update)),
	regex("GET", /^\/api\/admin\/statistics\/job\/[a-z-]+$/, toEnv(adminStatistics.getStatsJob)),
	regex("GET", /^\/api\/admin\/attachments\/\d+$/, toCtx(adminAttachment.getById)),
	regex("DELETE", /^\/api\/admin\/attachments\/\d+$/, toEnv(adminAttachment.remove)),
	regex("GET", /^\/api\/admin\/ip-bans\/\d+$/, toCtx(adminIpBan.getById)),
	regex("PATCH", /^\/api\/admin\/ip-bans\/\d+$/, toEnv(adminIpBan.update)),
	regex("DELETE", /^\/api\/admin\/ip-bans\/\d+$/, toEnv(adminIpBan.remove)),
	regex("GET", /^\/api\/admin\/censor-words\/\d+$/, toCtx(adminCensorWord.getById)),
	regex("PATCH", /^\/api\/admin\/censor-words\/\d+$/, toEnv(adminCensorWord.update)),
	regex("DELETE", /^\/api\/admin\/censor-words\/\d+$/, toEnv(adminCensorWord.remove)),
	regex("GET", /^\/api\/admin\/reports\/\d+$/, toCtx(adminReport.getById)),
	regex("PATCH", /^\/api\/admin\/reports\/\d+$/, toEnv(adminReport.update)),
	regex("GET", /^\/api\/admin\/admin-logs\/\d+$/, toCtx(adminAdminLog.getById)),
	regex("GET", /^\/api\/admin\/announcements\/\d+$/, toCtx(adminAnnouncement.getById)),
	regex("PATCH", /^\/api\/admin\/announcements\/\d+$/, toEnv(adminAnnouncement.update)),
	regex("DELETE", /^\/api\/admin\/announcements\/\d+$/, toEnv(adminAnnouncement.remove)),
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
