import type { NextRequest } from "next/server";
import { forwardForumProxy } from "@/lib/forum-proxy-routes";

async function handle(
	request: NextRequest | Request,
	context: { params: Promise<{ path: string[] }> },
): Promise<Response> {
	const { path = [] } = await context.params;
	const segments = Array.isArray(path) ? path : [path];
	return forwardForumProxy(request, segments);
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
