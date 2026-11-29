import type { NextRequest } from "next/server";
import { createProxyHandler } from "@/lib/admin-proxy";
import { forwardAdminProxy } from "@/lib/admin-proxy-routes";

async function handle(
	request: NextRequest,
	admin: Parameters<Parameters<typeof createProxyHandler>[0]>[1],
	context: Parameters<Parameters<typeof createProxyHandler>[0]>[2],
): Promise<Response> {
	const { path = [] } = await context.params;
	const segments = Array.isArray(path) ? path : [path];
	return forwardAdminProxy(request, admin, segments);
}

export const GET = createProxyHandler(handle);
export const POST = createProxyHandler(handle);
export const PUT = createProxyHandler(handle);
export const PATCH = createProxyHandler(handle);
export const DELETE = createProxyHandler(handle);
