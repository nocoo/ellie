import { NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next-auth", () => ({
	default: () => ({ handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }),
}));
vi.mock("next-auth/providers/credentials", () => ({
	default: vi.fn(),
}));
vi.mock("next/headers", () => ({
	headers: vi.fn(),
}));
vi.mock("next/server", () => ({
	NextResponse: {
		redirect: vi.fn((url: URL) => ({ type: "redirect", url })),
		next: vi.fn(() => ({ type: "next" })),
	},
}));

const mockAuth = vi.fn(async (): Promise<unknown> => null);
vi.mock("@/auth", () => ({
	auth: () => mockAuth(),
}));

import {
	buildRedirectUrl,
	clearRequireLoginCacheForTests,
	isForumAuthRoute,
	isMessagesRoute,
	isPublicRoute,
	proxy,
	resolveProxyAction,
} from "@/proxy";

const makeUrl = (path: string) => new URL(path, "https://example.com");
const forumSession = (name = "testuser") => ({ user: { name } });

function makeMockNextRequest(path: string, headers?: Headers) {
	return {
		headers: headers ?? { get: () => null },
		nextUrl: makeUrl(path),
	} as any;
}

describe("route predicates", () => {
	it.each<[string, boolean]>([
		["/default-avatar.gif", true],
		["/login", true],
		["/register", true],
		["/api/auth/signin", true],
		["/api/auth/callback/google", true],
		["/", true],
		["/forums", true],
		["/forums/10", true],
		["/forums/10/some-slug", true],
		["/threads", true],
		["/threads/123", true],
		["/threads/new", false],
		["/users", true],
		["/users/42", true],
		["/digest", true],
		["/search", true],
	])("isPublicRoute(%s) === %s", (path, expected) => {
		expect(isPublicRoute(path)).toBe(expected);
	});

	it.each<[string, boolean]>([
		["/threads/new", true],
		["/threads/123", false],
		["/", false],
		["/login", false],
	])("isForumAuthRoute(%s) === %s", (path, expected) => {
		expect(isForumAuthRoute(path)).toBe(expected);
	});

	it.each<[string, boolean]>([
		["/messages", true],
		["/messages/123", true],
		["/", false],
		["/threads/new", false],
	])("isMessagesRoute(%s) === %s", (path, expected) => {
		expect(isMessagesRoute(path)).toBe(expected);
	});
});

describe("resolveProxyAction", () => {
	const authed = forumSession();

	it.each<[string, ReturnType<typeof forumSession> | null, boolean | undefined, string]>([
		// Public routes (anon + authed)
		["/default-avatar.gif", null, true, "next"],
		["/login", null, undefined, "next"],
		["/api/auth/signin", null, undefined, "next"],
		["/", null, undefined, "next"],
		["/forums/10", null, undefined, "next"],
		["/threads/123", null, undefined, "next"],
		["/users/42", null, undefined, "next"],
		["/digest", null, undefined, "next"],
		["/search", null, undefined, "next"],
		["/register", null, undefined, "next"],
		["/", authed, undefined, "next"],
		["/forums", authed, undefined, "next"],
		["/forums/10", authed, undefined, "next"],
		["/threads/123", authed, undefined, "next"],
		["/login", authed, undefined, "next"],
		["/register", authed, undefined, "redirect:/"],

		// Auth & messages routes
		["/threads/new", null, undefined, "redirect:/login"],
		["/threads/new", authed, undefined, "next"],
		["/messages", null, undefined, "redirect:/login?redirect=%2Fmessages"],
		["/messages?to=123", null, undefined, "redirect:/login?redirect=%2Fmessages%3Fto%3D123"],
		["/messages", authed, undefined, "next"],
		["/messages/123", authed, undefined, "next"],

		// require_login flag
		["/", null, false, "next"],
		["/forums/10", null, false, "next"],
		["/threads/123", null, false, "next"],
		["/", null, true, "redirect:/login"],
		["/forums/10", null, true, "redirect:/login"],
		["/threads/123", null, true, "redirect:/login"],
		["/digest", null, true, "redirect:/login"],
		["/search", null, true, "redirect:/login"],
		["/", authed, true, "next"],
		["/forums/10", authed, true, "next"],
		["/threads/123", authed, true, "next"],
		["/login", null, true, "next"],
		["/register", null, true, "next"],
		["/api/auth/signin", null, true, "next"],

		// Unknown non-public catch-all
		["/some-unknown-route", null, undefined, "redirect:/login"],
		["/some-unknown-route", authed, undefined, "next"],
	])("%s (authed=%s, requireLogin=%s) -> %s", (path, session, requireLogin, expected) => {
		expect(resolveProxyAction(makeUrl(path), session, requireLogin)).toBe(expected);
	});
});

describe("buildRedirectUrl", () => {
	it.each<[string, Record<string, string> | undefined, string]>([
		[
			"https://app.example.com/threads/new",
			{ "x-forwarded-host": "evil.example.com", "x-forwarded-proto": "https" },
			"https://app.example.com/login",
		],
		[
			"https://app.example.com/threads/new",
			{ "x-forwarded-host": "app.example.com", "x-forwarded-proto": "http" },
			"https://app.example.com/login",
		],
		["https://app.example.com/path", undefined, "https://app.example.com/login"],
		[
			"http://localhost:3000/threads/new",
			{ "x-forwarded-host": "evil.example.com", "x-forwarded-proto": "https" },
			"http://localhost:3000/login",
		],
	])(
		"anchors redirect on request origin (%s, ignoring forwarded headers)",
		(url, headers, expected) => {
			const req = {
				headers: { get: (name: string) => headers?.[name] ?? null },
				nextUrl: { origin: new URL(url).origin },
			} as Parameters<typeof buildRedirectUrl>[0];
			expect(buildRedirectUrl(req, "/login").href).toBe(expected);
		},
	);
});

describe("proxy", () => {
	const originalFetch = globalThis.fetch;
	const originalEnv = { ...process.env };

	beforeEach(() => {
		vi.clearAllMocks();
		clearRequireLoginCacheForTests();
		process.env.WORKER_API_URL = "https://worker.example.com";
		process.env.FORUM_API_KEY = "test-key";
		globalThis.fetch = vi.fn(
			async () =>
				new Response(JSON.stringify({ data: { "features.access.require_login": false } }), {
					status: 200,
				}),
		) as any;
	});

	afterEach(() => {
		globalThis.fetch = originalFetch;
		process.env.WORKER_API_URL = originalEnv.WORKER_API_URL;
		process.env.FORUM_API_KEY = originalEnv.FORUM_API_KEY;
		if (originalEnv.ANALYTICS_INGEST_KEY === undefined) {
			Reflect.deleteProperty(process.env, "ANALYTICS_INGEST_KEY");
		} else {
			process.env.ANALYTICS_INGEST_KEY = originalEnv.ANALYTICS_INGEST_KEY;
		}
	});

	it.each(["/login", "/register", "/api/auth/csrf", "/api/auth/callback/credentials"])(
		"keeps %s reachable without reading the access policy",
		async (path) => {
			mockAuth.mockResolvedValue(null);
			expect((await proxy(makeMockNextRequest(path))).type).toBe("next");
			expect(globalThis.fetch).not.toHaveBeenCalled();
		},
	);

	it.each(["/threads/new", "/messages", "/messages?to=123", "/unknown"])(
		"rejects unauthenticated %s without reading the access policy",
		async (path) => {
			mockAuth.mockResolvedValue(null);
			const result = await proxy(makeMockNextRequest(path));
			expect(result.type).toBe("redirect");
			expect(result.url.pathname).toBe("/login");
			if (path.startsWith("/messages")) {
				expect(result.url.searchParams.get("redirect")).toBe(path);
			}
			expect(globalThis.fetch).not.toHaveBeenCalled();
		},
	);

	it("skips policy reads only for a verified user, not an unverified cookie or empty session", async () => {
		mockAuth.mockResolvedValueOnce(forumSession());
		expect((await proxy(makeMockNextRequest("/"))).type).toBe("next");
		expect(globalThis.fetch).not.toHaveBeenCalled();

		vi.mocked(globalThis.fetch).mockResolvedValue(
			new Response(JSON.stringify({ data: { "features.access.require_login": true } })),
		);
		for (const session of [null, {}]) {
			mockAuth.mockResolvedValueOnce(session);
			const req = makeMockNextRequest(
				"/",
				new Headers({ cookie: "authjs.session-token=unverified" }),
			);
			expect((await proxy(req)).type).toBe("redirect");
		}
		expect(globalThis.fetch).toHaveBeenCalledTimes(1);
	});

	it.each<[string, Record<string, string>, string, string | null]>([
		["/", { "x-ellie-home": "0" }, "x-ellie-home", "1"],
		["/threads/42", { "x-ellie-home": "1" }, "x-ellie-home", "0"],
		["/forums/2", { "x-ellie-forum-list": "999:999:999" }, "x-ellie-forum-list", "2:1:0"],
		[
			"/forums/2/3?typeId=4",
			{ "x-ellie-forum-list": "999:999:999" },
			"x-ellie-forum-list",
			"2:3:4",
		],
		["/threads/2", { "x-ellie-forum-list": "999:999:999" }, "x-ellie-forum-list", null],
		["/threads/2", { "x-ellie-thread": "999?last=1" }, "x-ellie-thread", "2?"],
		[
			"/threads/2/3?last=1&cursor=bad",
			{ "x-ellie-thread": "999?last=1" },
			"x-ellie-thread",
			"2?page=3",
		],
		["/forums/2", { "x-ellie-thread": "999?last=1" }, "x-ellie-thread", null],
		[
			"/threads/42",
			{ "x-ellie-prefetch": "0", "next-router-prefetch": "1" },
			"x-ellie-prefetch",
			"1",
		],
		["/threads/42", { "x-ellie-prefetch": "1" }, "x-ellie-prefetch", "0"],
	])("overwrites internal hint %s on %s -> %s", async (path, incoming, headerName, expected) => {
		mockAuth.mockResolvedValue(null);
		await proxy(makeMockNextRequest(path, new Headers(incoming)));
		const options = vi.mocked(NextResponse.next).mock.calls.at(-1)?.[0];
		expect(new Headers(options?.request?.headers).get(headerName)).toBe(expected);
	});

	it("allows public/authenticated routes, fails open on missing env or fetch error, and never posts to retired ingest", async () => {
		mockAuth.mockResolvedValue(null);
		expect((await proxy(makeMockNextRequest("/"))).type).toBe("next");

		mockAuth.mockResolvedValue(forumSession());
		expect((await proxy(makeMockNextRequest("/threads/new"))).type).toBe("next");

		clearRequireLoginCacheForTests();
		process.env.WORKER_API_URL = "";
		process.env.FORUM_API_KEY = "";
		mockAuth.mockResolvedValue(null);
		expect((await proxy(makeMockNextRequest("/"))).type).toBe("next");

		clearRequireLoginCacheForTests();
		process.env.WORKER_API_URL = "https://worker.example.com";
		process.env.FORUM_API_KEY = "test-key";
		globalThis.fetch = vi.fn(async () => {
			throw new Error("network");
		}) as any;
		expect((await proxy(makeMockNextRequest("/"))).type).toBe("next");

		clearRequireLoginCacheForTests();
		process.env.ANALYTICS_INGEST_KEY = "ingest-secret";
		const urls: string[] = [];
		globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
			urls.push(typeof input === "string" ? input : input.toString());
			return new Response(JSON.stringify({ data: { "features.access.require_login": false } }), {
				status: 200,
			});
		}) as unknown as typeof fetch;
		mockAuth.mockResolvedValue({ user: { id: 42, provider: "credentials" } });
		await proxy(makeMockNextRequest("/"));
		expect(urls.some((url) => url.includes("/api/internal/analytics/ingest"))).toBe(false);
	});
});
