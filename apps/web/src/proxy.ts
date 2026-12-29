import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { resolveTrustedClientIp } from "@/lib/client-ip";
import { FORUM_LIST_LOCATION_HEADER, forumListLocationFromUrl } from "@/lib/forum-list-location";
import { resolveLegacyDiscuzRedirect } from "@/lib/legacy-url";
import { THREAD_LOCATION_HEADER, threadLocationFromUrl } from "@/lib/thread-location";
import { createTtlCache } from "@/lib/ttl-cache";

function isAlwaysPublicRoute(pathname: string): boolean {
	if (pathname === "/default-avatar.gif" || pathname === "/robots.txt") return true;
	if (pathname === "/login" || pathname === "/register") return true;
	if (pathname.startsWith("/api/auth")) return true;
	return false;
}

export function isPublicRoute(pathname: string): boolean {
	if (isAlwaysPublicRoute(pathname)) return true;

	if (pathname === "/") return true;
	if (pathname === "/digest" || pathname === "/search") return true;
	if (pathname.startsWith("/forums/") || pathname === "/forums") return true;
	if (pathname.startsWith("/users/") || pathname === "/users") return true;
	if (pathname.startsWith("/posts/")) return true;

	if (pathname.startsWith("/threads/")) {
		return pathname !== "/threads/new";
	}
	if (pathname === "/threads") return true;

	return false;
}

export function isForumAuthRoute(pathname: string): boolean {
	return pathname === "/threads/new";
}

export function isMessagesRoute(pathname: string): boolean {
	return pathname === "/messages" || pathname.startsWith("/messages/");
}

export function resolveProxyAction(
	nextUrl: URL,
	forumSession: { user?: { name?: string | null } } | null,
	requireLogin = false,
): string {
	const pathname = nextUrl.pathname;
	const isForumLoggedIn = !!forumSession?.user;

	// Always-public routes (login, register, api/auth) are never blocked
	if (isAlwaysPublicRoute(pathname)) {
		if (pathname === "/register" && isForumLoggedIn) {
			return "redirect:/";
		}

		return "next";
	}

	if (requireLogin && isPublicRoute(pathname) && !isForumLoggedIn) {
		return "redirect:/login";
	}

	if (isPublicRoute(pathname)) {
		return "next";
	}

	if (isMessagesRoute(pathname)) {
		if (!isForumLoggedIn) {
			const target = pathname + nextUrl.search;
			return `redirect:/login?redirect=${encodeURIComponent(target)}`;
		}
		return "next";
	}

	if (isForumAuthRoute(pathname)) {
		if (!isForumLoggedIn) return "redirect:/login";
		return "next";
	}

	if (!isForumLoggedIn) return "redirect:/login";

	return "next";
}

function getWorkerUrl(): string {
	const url = process.env.WORKER_API_URL;
	if (!url) {
		return "";
	}
	return url.replace(/\/+$/, "");
}

function getApiKey(): string {
	return process.env.FORUM_API_KEY || "";
}

async function loadRequireLogin(): Promise<boolean> {
	const workerUrl = getWorkerUrl();
	const apiKey = getApiKey();

	if (!workerUrl || !apiKey) {
		return false;
	}

	try {
		const res = await fetch(`${workerUrl}/api/v1/settings?prefix=features.access.require_login`, {
			headers: { "X-API-Key": apiKey },
			cache: "no-store",
		});
		if (!res.ok) return false;
		const data = await res.json();
		const value = data.data?.["features.access.require_login"];
		return value === true || value === "true";
	} catch {
		// On error, default to false (don't block access)
		return false;
	}
}

const requireLoginSettingCache = createTtlCache<boolean>({
	expirationMs: 60_000,
	load: () => loadRequireLogin(),
});

async function getRequireLogin(): Promise<boolean> {
	return requireLoginSettingCache.get();
}

export function clearRequireLoginCacheForTests(): void {
	requireLoginSettingCache.clear();
}

// Derive redirect origin solely from req.nextUrl (never x-forwarded-host/proto) to prevent open redirects.
export function buildRedirectUrl(req: NextRequest, pathname: string): URL {
	return new URL(pathname, req.nextUrl.origin);
}

export async function proxy(request: NextRequest) {
	// Legacy Discuz URL → canonical path-segment URL. MUST run BEFORE
	// auth() / require_login / analytics so legacy hits never trigger
	// session lookups or page-view ingest (they're pre-content). The
	// helper is pure: it only inspects the URL and decides if a 301
	// applies. Unknown / canonical URLs return null and we fall
	// through to the normal proxy flow.
	const legacy = resolveLegacyDiscuzRedirect(request.nextUrl);
	if (legacy) {
		return NextResponse.redirect(
			new URL(legacy.destination, request.nextUrl.origin),
			legacy.status ?? 301,
		);
	}

	const forumSession = await auth();
	const pathname = request.nextUrl.pathname;
	const requireLogin =
		!forumSession?.user && isPublicRoute(pathname) && !isAlwaysPublicRoute(pathname)
			? await getRequireLogin()
			: false;

	const action = resolveProxyAction(request.nextUrl, forumSession, requireLogin);

	if (action === "next") {
		const clientIp = resolveTrustedClientIp(request);
		const requestHeaders = new Headers(request.headers);
		requestHeaders.set("x-ellie-home", request.nextUrl.pathname === "/" ? "1" : "0");
		const forumLocation = forumListLocationFromUrl(request.nextUrl);
		if (forumLocation) requestHeaders.set(FORUM_LIST_LOCATION_HEADER, forumLocation);
		else requestHeaders.delete(FORUM_LIST_LOCATION_HEADER);
		const threadLocation = threadLocationFromUrl(request.nextUrl);
		if (threadLocation) requestHeaders.set(THREAD_LOCATION_HEADER, threadLocation);
		else requestHeaders.delete(THREAD_LOCATION_HEADER);
		// Mirror prefetch flag because Next.js strips Flight headers before server component headers().
		requestHeaders.set(
			"x-ellie-prefetch",
			request.headers.get("next-router-prefetch") === "1" ? "1" : "0",
		);
		// Always overwrite/strip client-supplied x-forwarded-client-ip at the proxy trust boundary.
		if (clientIp) {
			requestHeaders.set("x-forwarded-client-ip", clientIp);
		} else {
			requestHeaders.delete("x-forwarded-client-ip");
		}
		return NextResponse.next({ request: { headers: requestHeaders } });
	}
	const target = action.replace("redirect:", "");
	return NextResponse.redirect(buildRedirectUrl(request, target));
}

export const config = {
	matcher: [
		"/forums/:path*",
		"/threads/:path*",
		"/((?!_next/static|_next/image|favicon.ico|robots\\.txt$|.*\\.png$|.*\\.ico$|.*\\.svg$|api/(?!auth)).*)",
	],
};
