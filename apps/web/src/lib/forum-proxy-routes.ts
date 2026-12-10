import "server-only";

import { parseStrictPositiveId } from "@ellie/shared";
import type { EmailRequestCodeBody, EmailVerifyCodeBody } from "@ellie/types";
import { type NextRequest, NextResponse } from "next/server";
import { getDailyStatistics } from "@/lib/daily-statistics";
import {
	invalidateDisplayAfterWrite,
	mutationForumId,
	mutationThreadId,
	parseRouteId,
} from "@/lib/display-invalidation";
import {
	FORUM_PROXY_ROUTES,
	type ForumProxyBodyMode,
	type ForumProxyInvalidateMode,
	type ForumProxyRouteSpec,
	type ForumProxyValidateMode,
	matchForumProxyRoute,
} from "@/lib/forum-proxy-allowlist";
import { type ProxyBodyMode, type ProxyRouteHandler, proxyRoute } from "@/lib/forum-route-proxy";
import { getMemoryRuntime } from "@/lib/memory-runtime";
import { invalidateUnreadEstimate, readUnreadEstimate } from "@/lib/message-unread";

export {
	FORUM_PROXY_ROUTES,
	type ForumProxyAuthMode,
	type ForumProxyBodyMode,
	type ForumProxyInvalidateMode,
	type ForumProxyMethod,
	type ForumProxyQueryMode,
	type ForumProxyRouteSpec,
	type ForumProxyValidateMode,
	type MatchedForumProxyRoute,
	matchForumProxyRoute,
} from "@/lib/forum-proxy-allowlist";

type RouteParams = Record<string, string>;

const BODY_READERS: Record<
	Exclude<ForumProxyBodyMode, "json" | "empty" | "none">,
	(request: Request) => Promise<unknown>
> = {
	"email-correct": async (request) => {
		const raw = (await request.json()) as Partial<Record<string, unknown>>;
		return { email: raw.email as string };
	},
	"email-request-code": async (request): Promise<EmailRequestCodeBody> => {
		const raw = (await request.json()) as Partial<Record<string, unknown>>;
		return {
			email: raw.email as string,
			capToken: typeof raw.capToken === "string" ? raw.capToken : "",
		};
	},
	"email-verify": async (request): Promise<EmailVerifyCodeBody> => {
		const raw = (await request.json()) as Partial<Record<string, unknown>>;
		return {
			email: raw.email as string,
			code: raw.code as string,
		};
	},
};

const VALIDATORS: Record<
	ForumProxyValidateMode,
	(request: NextRequest | Request, params: RouteParams) => Response | null
> = {
	"post-comments": (request) => {
		if (!new URL(request.url).searchParams.get("postId")) {
			return NextResponse.json(
				{ error: { code: "INVALID_REQUEST", message: "postId is required" } },
				{ status: 400 },
			);
		}
		return null;
	},
	"post-locate": (_request, params) => {
		if (parseStrictPositiveId(params.id) == null) {
			return NextResponse.json(
				{ error: { code: "POST_NOT_FOUND", message: "Post not found" } },
				{ status: 404 },
			);
		}
		return null;
	},
	"user-id": (_request, params) => {
		const userId = Number.parseInt(params.id, 10);
		if (Number.isNaN(userId) || userId <= 0) {
			return NextResponse.json(
				{ error: { code: "INVALID_ID", message: "Invalid user ID" } },
				{ status: 400 },
			);
		}
		return null;
	},
};

function threadDetailTarget(id: string): { threadId: number } | { all: true } {
	const threadId = parseRouteId(id);
	return threadId != null ? { threadId } : { all: true };
}

const INVALIDATORS: Record<
	ForumProxyInvalidateMode,
	(result: unknown, ctx: { params: RouteParams }) => Promise<void> | void
> = {
	homeDisplay: () => {
		invalidateDisplayAfterWrite({ homeDisplay: true });
	},
	forumSummaries: () => {
		invalidateDisplayAfterWrite({ forumSummaries: true });
	},
	threadHomeDisplay: (_result, { params }) => {
		invalidateDisplayAfterWrite({ homeDisplay: true, threadDetail: threadDetailTarget(params.id) });
	},
	threadForumSummaries: (_result, { params }) => {
		invalidateDisplayAfterWrite({
			forumSummaries: true,
			threadDetail: threadDetailTarget(params.id),
		});
	},
	threadRecommend: (_result, { params }) => {
		getMemoryRuntime().clear("forum-read");
		invalidateDisplayAfterWrite({ homeDisplay: true, threadDetail: threadDetailTarget(params.id) });
	},
	threadDetailAll: () => {
		invalidateDisplayAfterWrite({ threadDetail: { all: true } });
	},
	unread: () => invalidateUnreadEstimate(),
	unreadWithReceiver: async (result) => {
		const receiverId = (result as { data?: { receiverId?: number } })?.data?.receiverId;
		await invalidateUnreadEstimate(receiverId);
	},
	postCreated: (result) => {
		const r = result as { data?: unknown; meta?: Record<string, unknown> };
		const forumId = mutationForumId(r);
		getDailyStatistics().optimistic({ kind: "post", forumId });
		const sticky = r?.meta && "threadSticky" in r.meta ? r.meta.threadSticky : null;
		const threadId = mutationThreadId(r);
		invalidateDisplayAfterWrite({
			forumId,
			forumIds: forumId && (sticky === 0 || sticky === 1) ? [forumId] : [],
			threadDetail: threadId != null ? { threadId } : undefined,
			forumSummaries: true,
		});
	},
	threadCreated: (result) => {
		const r = result as { data?: { typeId?: number } };
		const forumId = mutationForumId(r);
		getDailyStatistics().optimistic({ kind: "thread", forumId, typeId: r.data?.typeId });
		invalidateDisplayAfterWrite({ forumId, forumSummaries: true });
	},
};

function resolveBody(body: ForumProxyBodyMode | undefined): ProxyBodyMode | undefined {
	if (!body || body === "json" || body === "empty" || body === "none") return body;
	return BODY_READERS[body];
}

function buildPath(spec: ForumProxyRouteSpec, params: RouteParams): string {
	if (spec.validate === "user-id") {
		return `/api/v1/users/${Number.parseInt(params.id, 10)}`;
	}
	const resolved = spec.pattern
		.split("/")
		.map((seg) => (seg.startsWith(":") ? encodeURIComponent(params[seg.slice(1)] ?? "") : seg))
		.join("/");
	return `/api/v1/${resolved}`;
}

function buildHandler(spec: ForumProxyRouteSpec): ProxyRouteHandler<RouteParams> {
	return proxyRoute<RouteParams>({
		method: spec.method,
		path: (params) => buildPath(spec, params),
		auth: spec.auth,
		body: resolveBody(spec.body),
		query: spec.query,
		successStatus: spec.successStatus,
		noContent: spec.noContent,
		getAllOnPublic: spec.getAllOnPublic,
		omitClientOnGet: spec.omitClientOnGet,
		validateRequest: spec.validate ? VALIDATORS[spec.validate] : undefined,
		read: spec.read === "unread-estimate" ? readUnreadEstimate : undefined,
		onSuccess: spec.invalidate ? INVALIDATORS[spec.invalidate] : undefined,
		debugTag: spec.pattern,
	});
}

const HANDLERS = new Map<ForumProxyRouteSpec, ProxyRouteHandler<RouteParams>>(
	FORUM_PROXY_ROUTES.map((spec) => [spec, buildHandler(spec)]),
);

export async function forwardForumProxy(
	request: NextRequest | Request,
	segments: string[],
): Promise<Response> {
	const match = matchForumProxyRoute(request.method, segments);
	if (!match) {
		return NextResponse.json(
			{ error: { code: "NOT_FOUND", message: "Not found" } },
			{ status: 404, headers: { "Cache-Control": "no-store" } },
		);
	}

	const handler = HANDLERS.get(match.spec) as ProxyRouteHandler<RouteParams>;
	const response = await handler(request, { params: Promise.resolve(match.params) });
	if (match.spec.noStorePrivate) {
		response.headers.set("Cache-Control", "private, no-store");
	}
	return response;
}
