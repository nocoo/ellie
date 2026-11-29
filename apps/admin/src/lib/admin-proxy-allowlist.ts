export type AdminProxyMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type AdminProxyBodyMode = "none" | "json" | "optional-json";

export interface AdminProxyRouteSpec {
	method: AdminProxyMethod;
	pattern: string;
	query?: boolean;
	body?: AdminProxyBodyMode;
	noStorePrivate?: boolean;
}

interface CompiledRoute extends AdminProxyRouteSpec {
	segments: string[];
}

export const ADMIN_PROXY_ROUTES: readonly AdminProxyRouteSpec[] = [
	{ method: "GET", pattern: "admin-logs", query: true },
	{ method: "GET", pattern: "admin-logs/:id" },
	{ method: "GET", pattern: "analytics/checkin", query: true },
	{ method: "GET", pattern: "analytics/forum-dist", query: true },
	{ method: "GET", pattern: "analytics/overview" },
	{ method: "GET", pattern: "analytics/today/logins" },
	{ method: "GET", pattern: "analytics/today/logins/list", query: true, noStorePrivate: true },
	{ method: "GET", pattern: "analytics/trend", query: true },
	{ method: "GET", pattern: "announcements", query: true },
	{ method: "POST", pattern: "announcements", body: "json" },
	{ method: "POST", pattern: "announcements/batch-delete", body: "json" },
	{ method: "GET", pattern: "announcements/:id" },
	{ method: "PATCH", pattern: "announcements/:id", body: "json" },
	{ method: "DELETE", pattern: "announcements/:id" },
	{ method: "GET", pattern: "attachments", query: true },
	{ method: "POST", pattern: "attachments/batch-delete", body: "json" },
	{ method: "GET", pattern: "attachments/:id" },
	{ method: "DELETE", pattern: "attachments/:id" },
	{ method: "GET", pattern: "censor-words", query: true },
	{ method: "POST", pattern: "censor-words", body: "json" },
	{ method: "POST", pattern: "censor-words/batch-delete", body: "json" },
	{ method: "POST", pattern: "censor-words/test", body: "json" },
	{ method: "GET", pattern: "censor-words/:id" },
	{ method: "PATCH", pattern: "censor-words/:id", body: "json" },
	{ method: "DELETE", pattern: "censor-words/:id" },
	{ method: "PATCH", pattern: "forum-thread-types/:id", body: "json" },
	{ method: "DELETE", pattern: "forum-thread-types/:id" },
	{ method: "GET", pattern: "forums", query: true },
	{ method: "POST", pattern: "forums", body: "json" },
	{ method: "POST", pattern: "forums/reorder", body: "json" },
	{ method: "GET", pattern: "forums/:id" },
	{ method: "PATCH", pattern: "forums/:id", body: "json" },
	{ method: "DELETE", pattern: "forums/:id" },
	{ method: "POST", pattern: "forums/:id/merge", body: "json" },
	{ method: "PATCH", pattern: "forums/:id/thread-types-config", body: "json" },
	{ method: "GET", pattern: "forums/:id/thread-types" },
	{ method: "POST", pattern: "forums/:id/thread-types", body: "json" },
	{ method: "PATCH", pattern: "forums/:id/thread-types/reorder", body: "json" },
	{ method: "GET", pattern: "ip-bans", query: true },
	{ method: "POST", pattern: "ip-bans", body: "json" },
	{ method: "POST", pattern: "ip-bans/batch-delete", body: "json" },
	{ method: "GET", pattern: "ip-bans/check-ip", query: true },
	{ method: "GET", pattern: "ip-bans/:id" },
	{ method: "PATCH", pattern: "ip-bans/:id", body: "json" },
	{ method: "DELETE", pattern: "ip-bans/:id" },
	{ method: "GET", pattern: "ip-lookup", query: true },
	{ method: "POST", pattern: "kv/delete", body: "optional-json" },
	{ method: "GET", pattern: "kv/get", query: true },
	{ method: "GET", pattern: "kv/inspect", query: true },
	{ method: "GET", pattern: "kv/list", query: true },
	{ method: "GET", pattern: "kv/metrics", query: true },
	{ method: "GET", pattern: "kv/operations", query: true },
	{ method: "GET", pattern: "kv/overview" },
	{ method: "POST", pattern: "kv/rebuild", body: "optional-json" },
	{ method: "POST", pattern: "kv/refresh", body: "optional-json" },
	{ method: "POST", pattern: "kv/snapshot" },
	{ method: "GET", pattern: "posts", query: true },
	{ method: "POST", pattern: "posts/batch-delete", body: "json" },
	{ method: "GET", pattern: "posts/:id" },
	{ method: "PATCH", pattern: "posts/:id", body: "json" },
	{ method: "DELETE", pattern: "posts/:id" },
	{ method: "GET", pattern: "reports", query: true },
	{ method: "POST", pattern: "reports/batch-delete", body: "json" },
	{ method: "GET", pattern: "reports/:id" },
	{ method: "PATCH", pattern: "reports/:id", body: "json" },
	{ method: "GET", pattern: "settings", query: true },
	{ method: "PUT", pattern: "settings", body: "json" },
	{ method: "GET", pattern: "statistics/job/forums" },
	{ method: "GET", pattern: "statistics/job/post-forums" },
	{ method: "GET", pattern: "statistics/job/threads" },
	{ method: "GET", pattern: "statistics/job/users" },
	{ method: "POST", pattern: "statistics/recalc-forums" },
	{ method: "POST", pattern: "statistics/recalc-post-forums" },
	{ method: "POST", pattern: "statistics/recalc-threads", body: "optional-json" },
	{ method: "POST", pattern: "statistics/recalc-users", body: "optional-json" },
	{ method: "GET", pattern: "stats" },
	{ method: "GET", pattern: "stats/calibrate" },
	{ method: "POST", pattern: "stats/calibrate", body: "json" },
	{ method: "GET", pattern: "threads", query: true },
	{ method: "POST", pattern: "threads/batch-delete", body: "json" },
	{ method: "POST", pattern: "threads/batch-move", body: "json" },
	{ method: "GET", pattern: "threads/:id" },
	{ method: "PATCH", pattern: "threads/:id", body: "json" },
	{ method: "DELETE", pattern: "threads/:id" },
	{ method: "GET", pattern: "users", query: true },
	{ method: "GET", pattern: "users/batch", query: true },
	{ method: "POST", pattern: "users/batch-recalc-counters", body: "optional-json" },
	{ method: "POST", pattern: "users/batch-role", body: "json" },
	{ method: "POST", pattern: "users/batch-status", body: "json" },
	{ method: "GET", pattern: "users/staff" },
	{ method: "GET", pattern: "users/:id" },
	{ method: "PATCH", pattern: "users/:id", body: "json" },
	{ method: "POST", pattern: "users/:id/ban", body: "json" },
	{ method: "GET", pattern: "users/:id/checkins", query: true },
	{ method: "PATCH", pattern: "users/:id/checkins/streak", body: "json" },
	{ method: "PATCH", pattern: "users/:id/checkins/:dateLocal", body: "json" },
	{ method: "POST", pattern: "users/:id/nuke" },
	{ method: "POST", pattern: "users/:id/purge", body: "json" },
	{ method: "POST", pattern: "users/:id/recalc-counters" },
	{ method: "POST", pattern: "users/:id/unban" },
];

const COMPILED_ROUTES: CompiledRoute[] = ADMIN_PROXY_ROUTES.map((spec) => ({
	...spec,
	segments: spec.pattern.split("/"),
})).sort((a, b) => {
	// Static segments take precedence over :param segments at the same position.
	const len = Math.min(a.segments.length, b.segments.length);
	for (let i = 0; i < len; i++) {
		const aParam = a.segments[i].startsWith(":");
		const bParam = b.segments[i].startsWith(":");
		if (aParam !== bParam) return aParam ? 1 : -1;
	}
	return a.segments.length - b.segments.length;
});

function isUnsafeSegment(seg: string): boolean {
	return (
		seg === "" ||
		seg === "." ||
		seg === ".." ||
		seg.includes("/") ||
		seg.includes("\\") ||
		/%2f|%5c/i.test(seg)
	);
}

export function matchAdminProxyRoute(
	method: string,
	segments: string[],
): AdminProxyRouteSpec | null {
	if (segments.length === 0 || segments.some(isUnsafeSegment)) return null;
	const upper = method.toUpperCase();
	for (const route of COMPILED_ROUTES) {
		if (route.method !== upper || route.segments.length !== segments.length) continue;
		let matched = true;
		for (let i = 0; i < route.segments.length; i++) {
			const expected = route.segments[i];
			if (!expected.startsWith(":") && expected !== segments[i]) {
				matched = false;
				break;
			}
		}
		if (matched) return route;
	}
	return null;
}
