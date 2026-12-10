/**
 * Admin API proxy helpers.
 *
 * createProxyHandler() is a factory that produces Next.js API Route handlers.
 * Each handler:
 *   1. Validates CSRF origin (non-GET only)
 *   2. Verifies admin session (adminAuth() + resolveAdmin())
 *   3. Forwards the request to the Worker via adminApi
 *   4. Returns the Worker response as-is
 */

import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { type AdminInfo, resolveAdmin } from "@/lib/admin";
import { type AdminApiClient, adminApi, adminApiAs } from "@/lib/admin-api";
import { validateOrigin } from "@/lib/csrf";

export { getAllowedOrigins, validateOrigin } from "@/lib/csrf";

function jsonError(status: number, code: string, message: string) {
	return NextResponse.json(
		{ error: { code, message } },
		{ status, headers: { "Cache-Control": "no-store" } },
	);
}

type RouteContext = { params: Promise<Record<string, string | string[] | undefined>> };

type ProxyHandlerFn = (
	request: NextRequest,
	admin: AdminInfo,
	context: RouteContext,
) => Promise<Response>;

type NextRouteHandler = (request: NextRequest, context: RouteContext) => Promise<Response>;

/**
 * Create a Next.js API Route handler with admin auth + CSRF protection.
 *
 * Usage:
 * ```ts
 * export const GET = createProxyHandler(async (req, admin) => {
 *   const res = await adminApi.raw("GET", "/api/admin/users");
 *   return passthrough(res);
 * });
 * ```
 */
export function createProxyHandler(handler: ProxyHandlerFn): NextRouteHandler {
	return async (request: NextRequest, context: RouteContext) => {
		// 1. CSRF check for mutating methods
		if (request.method !== "GET" && request.method !== "HEAD") {
			if (!validateOrigin(request)) {
				return jsonError(403, "CSRF_REJECTED", "Origin not allowed");
			}
		}

		const session = await auth();
		const admin = resolveAdmin(session);
		if (!admin) {
			return jsonError(401, "UNAUTHORIZED", "Admin authentication required");
		}

		return handler(request, admin, context);
	};
}

export async function passthrough(workerResponse: Response): Promise<Response> {
	const body = await workerResponse.text();
	return new Response(body, {
		status: workerResponse.status,
		headers: {
			"Content-Type": workerResponse.headers.get("Content-Type") || "application/json",
		},
	});
}

export type { AdminApiClient };
export { adminApi, adminApiAs };
