export type ForumProxyMethod = "GET" | "POST" | "PATCH" | "DELETE";
export type ForumProxyAuthMode = "required" | "optional" | "none" | "patch";
export type ForumProxyBodyMode =
	| "json"
	| "empty"
	| "none"
	| "email-correct"
	| "email-request-code"
	| "email-verify";
export type ForumProxyQueryMode = "passthrough" | "none" | readonly string[];
export type ForumProxyValidateMode = "post-comments" | "post-locate" | "user-id";
export type ForumProxyInvalidateMode =
	| "homeDisplay"
	| "forumSummaries"
	| "threadHomeDisplay"
	| "threadForumSummaries"
	| "threadRecommend"
	| "threadDetailAll"
	| "unread"
	| "unreadWithReceiver"
	| "postCreated"
	| "threadCreated";

export interface ForumProxyRouteSpec {
	method: ForumProxyMethod;
	pattern: string;
	auth?: ForumProxyAuthMode;
	body?: ForumProxyBodyMode;
	query?: ForumProxyQueryMode;
	successStatus?: number;
	noContent?: boolean;
	getAllOnPublic?: boolean;
	omitClientOnGet?: boolean;
	validate?: ForumProxyValidateMode;
	read?: "unread-estimate";
	noStorePrivate?: boolean;
	invalidate?: ForumProxyInvalidateMode;
}

export interface MatchedForumProxyRoute {
	spec: ForumProxyRouteSpec;
	params: Record<string, string>;
}

interface CompiledRoute {
	spec: ForumProxyRouteSpec;
	segments: string[];
}

export const FORUM_PROXY_ROUTES: readonly ForumProxyRouteSpec[] = [
	{ method: "POST", pattern: "checkin", body: "json" },
	{ method: "GET", pattern: "checkin/status", query: "none" },
	{ method: "GET", pattern: "forums", auth: "optional", query: "none", getAllOnPublic: true },
	{
		method: "PATCH",
		pattern: "forums/:id/announcement",
		body: "json",
		invalidate: "homeDisplay",
	},
	{ method: "DELETE", pattern: "me/posts/:id", body: "empty", invalidate: "forumSummaries" },
	{ method: "PATCH", pattern: "me/posts/:id", body: "json", invalidate: "forumSummaries" },
	{
		method: "DELETE",
		pattern: "me/threads/:id",
		body: "empty",
		invalidate: "threadForumSummaries",
	},
	{ method: "GET", pattern: "messages", invalidate: "unread" },
	{
		method: "POST",
		pattern: "messages",
		body: "json",
		successStatus: 201,
		invalidate: "unreadWithReceiver",
	},
	{ method: "POST", pattern: "messages/mark-all-read", body: "empty", invalidate: "unread" },
	{
		method: "GET",
		pattern: "messages/unread-count",
		query: "none",
		read: "unread-estimate",
		noStorePrivate: true,
	},
	{ method: "GET", pattern: "messages/:id", query: "none", invalidate: "unread" },
	{ method: "DELETE", pattern: "messages/:id", body: "none", invalidate: "unread" },
	{
		method: "DELETE",
		pattern: "moderation/posts/:id",
		body: "empty",
		invalidate: "forumSummaries",
	},
	{
		method: "PATCH",
		pattern: "moderation/posts/:id",
		body: "json",
		invalidate: "forumSummaries",
	},
	{
		method: "DELETE",
		pattern: "moderation/threads/:id",
		body: "empty",
		invalidate: "threadForumSummaries",
	},
	{
		method: "PATCH",
		pattern: "moderation/threads/:id/close",
		body: "json",
		invalidate: "threadHomeDisplay",
	},
	{
		method: "PATCH",
		pattern: "moderation/threads/:id/digest",
		body: "json",
		invalidate: "threadHomeDisplay",
	},
	{
		method: "PATCH",
		pattern: "moderation/threads/:id/highlight",
		body: "json",
		invalidate: "threadHomeDisplay",
	},
	{
		method: "PATCH",
		pattern: "moderation/threads/:id/move",
		body: "json",
		invalidate: "threadForumSummaries",
	},
	{
		method: "POST",
		pattern: "moderation/threads/:id/recommend",
		body: "empty",
		invalidate: "threadRecommend",
	},
	{
		method: "DELETE",
		pattern: "moderation/threads/:id/recommend",
		body: "empty",
		invalidate: "threadRecommend",
	},
	{
		method: "PATCH",
		pattern: "moderation/threads/:id/sticky",
		body: "json",
		invalidate: "threadForumSummaries",
	},
	{
		method: "POST",
		pattern: "moderation/users/:id/ban",
		body: "empty",
		invalidate: "homeDisplay",
	},
	{ method: "GET", pattern: "moderation/users/:id/ip-records" },
	{
		method: "POST",
		pattern: "moderation/users/:id/mute",
		body: "empty",
		invalidate: "homeDisplay",
	},
	{
		method: "POST",
		pattern: "moderation/users/:id/nuke",
		body: "empty",
		invalidate: "forumSummaries",
	},
	{ method: "GET", pattern: "moderation/users/:id/status" },
	{
		method: "POST",
		pattern: "moderation/users/:id/unban",
		body: "empty",
		invalidate: "homeDisplay",
	},
	{
		method: "POST",
		pattern: "moderation/users/:id/unmute",
		body: "empty",
		invalidate: "homeDisplay",
	},
	{
		method: "GET",
		pattern: "post-comments",
		auth: "optional",
		query: ["postId", "limit"],
		omitClientOnGet: true,
		validate: "post-comments",
	},
	{
		method: "POST",
		pattern: "post-comments",
		body: "json",
		successStatus: 201,
		invalidate: "forumSummaries",
	},
	{ method: "GET", pattern: "posting-permission" },
	{ method: "POST", pattern: "posts", body: "json", successStatus: 201, invalidate: "postCreated" },
	{ method: "GET", pattern: "posts/:id/attachments", auth: "none", query: "none" },
	{
		method: "GET",
		pattern: "posts/:id/locate",
		auth: "optional",
		query: "none",
		validate: "post-locate",
	},
	{
		method: "POST",
		pattern: "posts/:id/rate",
		body: "json",
		successStatus: 201,
		invalidate: "threadDetailAll",
	},
	{ method: "GET", pattern: "posts/:id/ratings", auth: "optional", query: "none" },
	{
		method: "POST",
		pattern: "posts/:id/ratings/:ratingId/revoke",
		body: "empty",
		noContent: true,
		invalidate: "threadDetailAll",
	},
	{ method: "POST", pattern: "reports", body: "json", successStatus: 201 },
	{
		method: "POST",
		pattern: "threads",
		body: "json",
		successStatus: 201,
		invalidate: "threadCreated",
	},
	{
		method: "PATCH",
		pattern: "threads/:id",
		body: "json",
		invalidate: "threadForumSummaries",
	},
	{
		method: "PATCH",
		pattern: "users/me",
		auth: "patch",
		body: "json",
		invalidate: "forumSummaries",
	},
	{ method: "POST", pattern: "users/me/email/correct", body: "email-correct" },
	{ method: "POST", pattern: "users/me/email/request-code", body: "email-request-code" },
	{ method: "POST", pattern: "users/me/email/verify", body: "email-verify" },
	{ method: "POST", pattern: "users/me/password", body: "json" },
	{ method: "GET", pattern: "users/search", auth: "none" },
	{ method: "GET", pattern: "users/:id", auth: "optional", query: "none", validate: "user-id" },
];

const COMPILED_ROUTES: CompiledRoute[] = FORUM_PROXY_ROUTES.map((spec) => ({
	spec,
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

export function matchForumProxyRoute(
	method: string,
	segments: string[],
): MatchedForumProxyRoute | null {
	if (segments.length === 0 || segments.some(isUnsafeSegment)) return null;
	const upper = method.toUpperCase();
	for (const route of COMPILED_ROUTES) {
		if (route.spec.method !== upper || route.segments.length !== segments.length) continue;
		const params: Record<string, string> = {};
		let matched = true;
		for (let i = 0; i < route.segments.length; i++) {
			const expected = route.segments[i];
			if (expected.startsWith(":")) {
				params[expected.slice(1)] = segments[i];
			} else if (expected !== segments[i]) {
				matched = false;
				break;
			}
		}
		if (matched) return { spec: route.spec, params };
	}
	return null;
}
