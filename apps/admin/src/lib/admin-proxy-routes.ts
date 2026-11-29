import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import type { AdminInfo } from "@/lib/admin";
import { adminApiAs, passthrough } from "@/lib/admin-proxy";
import { matchAdminProxyRoute } from "@/lib/admin-proxy-allowlist";

export {
	ADMIN_PROXY_ROUTES,
	type AdminProxyBodyMode,
	type AdminProxyMethod,
	type AdminProxyRouteSpec,
	matchAdminProxyRoute,
} from "@/lib/admin-proxy-allowlist";

function noStoreJson(status: number, code: string, message: string): Response {
	return NextResponse.json(
		{ error: { code, message } },
		{ status, headers: { "Cache-Control": "no-store" } },
	);
}

export async function forwardAdminProxy(
	request: NextRequest,
	admin: AdminInfo,
	segments: string[],
): Promise<Response> {
	const spec = matchAdminProxyRoute(request.method, segments);
	if (!spec) {
		return noStoreJson(404, "NOT_FOUND", "Not found");
	}

	let body: unknown;
	const bodyMode = spec.body ?? "none";
	if (bodyMode === "json") {
		try {
			body = await request.json();
		} catch {
			return noStoreJson(400, "BAD_REQUEST", "Invalid JSON body");
		}
	} else if (bodyMode === "optional-json") {
		body = await request.json().catch(() => ({}));
	}

	const basePath = `/api/admin/${segments.map((s) => encodeURIComponent(s)).join("/")}`;
	const search = spec.query ? new URL(request.url).searchParams.toString() : "";
	const target = search ? `${basePath}?${search}` : basePath;

	const workerRes = await adminApiAs(admin, request).raw(spec.method, target, body);
	if (!spec.noStorePrivate) {
		return passthrough(workerRes);
	}

	const text = await workerRes.text();
	return new Response(text, {
		status: workerRes.status,
		headers: {
			"Content-Type": workerRes.headers.get("Content-Type") || "application/json",
			"Cache-Control": "no-store, private",
		},
	});
}
