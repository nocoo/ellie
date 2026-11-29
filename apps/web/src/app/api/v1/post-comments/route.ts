import { NextResponse } from "next/server";
import { invalidateDisplayAfterWrite } from "@/lib/display-invalidation";
import { proxyRoute } from "@/lib/forum-route-proxy";

export const GET = proxyRoute({
	method: "GET",
	path: () => "/api/v1/post-comments",
	auth: "optional",
	query: ["postId", "limit"],
	omitClientOnGet: true,
	validateRequest: (request) => {
		if (!new URL(request.url).searchParams.get("postId")) {
			return NextResponse.json(
				{ error: { code: "INVALID_REQUEST", message: "postId is required" } },
				{ status: 400 },
			);
		}
		return null;
	},
});

export const POST = proxyRoute({
	method: "POST",
	path: () => "/api/v1/post-comments",
	body: "json",
	successStatus: 201,
	onSuccess: () => {
		invalidateDisplayAfterWrite({ forumSummaries: true });
	},
});
