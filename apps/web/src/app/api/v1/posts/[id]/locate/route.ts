import { parseStrictPositiveId } from "@ellie/shared";
import { NextResponse } from "next/server";
import { proxyRoute } from "@/lib/forum-route-proxy";

export const GET = proxyRoute<{ id: string }>({
	method: "GET",
	path: (p) => `/api/v1/posts/${p.id}/locate`,
	auth: "optional",
	query: "none",
	validateRequest: (_req, params) => {
		if (parseStrictPositiveId(params.id) == null) {
			return NextResponse.json(
				{ error: { code: "POST_NOT_FOUND", message: "Post not found" } },
				{ status: 404 },
			);
		}
		return null;
	},
});
