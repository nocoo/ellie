import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/admin", () => ({ resolveAdmin: vi.fn() }));
vi.mock("@/lib/csrf", () => ({
	validateOrigin: vi.fn(() => true),
	getAllowedOrigins: vi.fn(() => ["http://localhost:7032"]),
}));

import { GET, POST } from "@/app/api/admin/memory-cache/route";
import { auth } from "@/auth";
import { resolveAdmin } from "@/lib/admin";

const mockAuth = auth as ReturnType<typeof vi.fn>;
const mockResolveAdmin = resolveAdmin as ReturnType<typeof vi.fn>;
const UPSTREAM_BASE = "http://web.internal:3000";
const ADMIN_KEY = "unit-memory-admin-key";
const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
let mockFetchFn: ReturnType<typeof vi.fn>;

const upstreamJson = (status: number, body: unknown, headers: Record<string, string> = {}) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json", ...headers },
	});

const OVERVIEW_DATA = {
	instance: {
		id: "web-1",
		version: "1.14.1",
		startedAt: "2026-09-23T09:00:00.000Z",
		uptimeMs: 120_000,
	},
	memory: { rssBytes: 1, heapUsedBytes: 1, estimatedPayloadBytes: 1, payloadLimitBytes: 8_388_608 },
	families: [
		{
			id: "forum-read",
			entries: 1,
			maxEntries: 1,
			hits: 2,
			misses: 1,
			evictions: 0,
			loadErrors: 0,
		},
	],
	entries: [
		{
			family: "forum-read",
			key: "site:1",
			createdAt: "2026-09-23T09:01:00.000Z",
			expiresAt: "2026-09-23T09:06:00.000Z",
			estimatedBytes: 32,
			preview: '{"threads":10}',
		},
	],
	pagination: { page: 1, limit: 50, total: 1 },
	buffers: {
		pendingThreads: 1,
		pendingViews: 2,
		pendingUsers: 3,
		oldestPendingAt: null,
		flushing: false,
		lastFlushAt: null,
		lastSuccessAt: null,
		unconfirmedViews: 0,
		droppedViews: 0,
		droppedActivities: 0,
	},
	history: [{ at: "2026-09-23T09:01:00.000Z", estimatedPayloadBytes: 1, pendingViews: 2 }],
};

const ctx = { params: Promise.resolve({}) } as never;
const makeGet = (qs: string) =>
	new Request(`http://localhost:7032/api/admin/memory-cache${qs}`, { method: "GET" }) as never;
const makePost = (body: string) =>
	new Request("http://localhost:7032/api/admin/memory-cache", {
		method: "POST",
		headers: { "Content-Type": "application/json", origin: "http://localhost:7032" },
		body,
	}) as never;

beforeEach(() => {
	process.env.WEB_MEMORY_ADMIN_URL = UPSTREAM_BASE;
	process.env.MEMORY_CACHE_ADMIN_KEY = ADMIN_KEY;
	mockFetchFn = vi.fn(() => Promise.resolve(upstreamJson(200, { data: OVERVIEW_DATA })));
	globalThis.fetch = mockFetchFn as never;
	mockAuth.mockResolvedValue({ user: { email: "alice@example.com", name: "Alice" } });
	mockResolveAdmin.mockReturnValue({ sub: "1", email: "alice@example.com", name: "Alice" });
});

afterEach(() => {
	globalThis.fetch = originalFetch;
	for (const key of ["WEB_MEMORY_ADMIN_URL", "MEMORY_CACHE_ADMIN_KEY"]) {
		if (originalEnv[key] === undefined) Reflect.deleteProperty(process.env, key);
		else process.env[key] = originalEnv[key];
	}
});

describe("GET /api/admin/memory-cache", () => {
	it("forwards validated query to configured Web origin with management key only", async () => {
		const res = await GET(makeGet("?family=forum-summary&page=2&limit=100"), ctx);
		expect(res.status).toBe(200);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		expect(res.headers.get("Location")).toBeNull();
		expect(((await res.json()) as { data: typeof OVERVIEW_DATA }).data.instance.id).toBe("web-1");

		expect(mockFetchFn).toHaveBeenCalledTimes(1);
		const [url, opts] = mockFetchFn.mock.calls[0] as [URL, RequestInit];
		expect(url.origin).toBe(UPSTREAM_BASE);
		expect(url.pathname).toBe("/api/internal/memory-cache");
		expect(url.searchParams.get("family")).toBe("forum-summary");
		expect(url.searchParams.get("page")).toBe("2");
		expect(url.searchParams.get("limit")).toBe("100");
		const headers = opts.headers as Record<string, string>;
		expect(headers["X-Ellie-Memory-Key"]).toBe(ADMIN_KEY);
		expect(headers.Authorization).toBeUndefined();
		expect(headers.Cookie).toBeUndefined();
		expect(opts.redirect).toBe("error");
	});

	it("never reflects an upstream error message containing the management secret", async () => {
		mockFetchFn.mockResolvedValueOnce(
			upstreamJson(400, { error: { code: "BAD_REQUEST", message: `Invalid header ${ADMIN_KEY}` } }),
		);
		const res = await GET(makeGet(""), ctx);
		expect(res.status).toBe(400);
		const text = await res.text();
		expect(text).not.toContain(ADMIN_KEY);
		expect(JSON.parse(text).error.message).toBe("Invalid request body");
	});

	it.each(["?evil=1", "?family=nope", "?page=0", "?limit=101", "?page=1&page=2"])(
		"rejects invalid query %s with 400 BAD_REQUEST",
		async (qs) => {
			const res = await GET(makeGet(qs), ctx);
			expect(res.status).toBe(400);
			expect(res.headers.get("Cache-Control")).toBe("no-store");
			expect(((await res.json()) as { error: { code: string } }).error.code).toBe("BAD_REQUEST");
			expect(mockFetchFn).not.toHaveBeenCalled();
		},
	);

	it.each([
		["missing URL", "WEB_MEMORY_ADMIN_URL", undefined],
		["missing key", "MEMORY_CACHE_ADMIN_KEY", undefined],
		["javascript: origin", "WEB_MEMORY_ADMIN_URL", "javascript:alert(1)"],
		["credentials in URL", "WEB_MEMORY_ADMIN_URL", "http://user:pass@web.internal:3000"],
		["malformed URL", "WEB_MEMORY_ADMIN_URL", "not a url"],
		["origin with path", "WEB_MEMORY_ADMIN_URL", "http://web.internal:3000/prefix"],
		["origin with query", "WEB_MEMORY_ADMIN_URL", "http://web.internal:3000?key=1"],
	] as const)("fails closed with 503 NOT_CONFIGURED on %s", async (_name, key, value) => {
		if (value === undefined) Reflect.deleteProperty(process.env, key);
		else process.env[key] = value;
		const res = await GET(makeGet(""), ctx);
		expect(res.status).toBe(503);
		expect(((await res.json()) as { error: { code: string } }).error.code).toBe("NOT_CONFIGURED");
		expect(mockFetchFn).not.toHaveBeenCalled();
	});

	it("maps contract 409 INSTANCE_CONFLICT envelope with no-store", async () => {
		mockFetchFn.mockResolvedValueOnce(
			upstreamJson(409, {
				error: { code: "INSTANCE_CONFLICT", message: "Memory cache instance changed" },
			}),
		);
		const res = await GET(makeGet(""), ctx);
		expect(res.status).toBe(409);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
			"INSTANCE_CONFLICT",
		);
	});

	it.each([
		[
			"non-JSON HTML",
			() =>
				new Response("<html>bad gateway</html>", {
					status: 502,
					headers: { "Content-Type": "text/html" },
				}),
		],
		["malformed data shape", () => upstreamJson(200, { data: { instance: {} } })],
		[
			"oversized Content-Length",
			() =>
				new Response("x".repeat(64), {
					status: 200,
					headers: {
						"Content-Type": "application/json",
						"Content-Length": String(3 * 1024 * 1024),
					},
				}),
		],
		["data envelope on 500", () => upstreamJson(500, { data: OVERVIEW_DATA })],
		[
			"error envelope on 200",
			() => upstreamJson(200, { error: { code: "INSTANCE_CONFLICT", message: "stale" } }),
		],
		[
			"unknown error code",
			() => upstreamJson(500, { error: { code: "SOMETHING_ELSE", message: "boom" } }),
		],
	] as const)(
		"wraps bad upstream (%s) as 502 UPSTREAM_UNAVAILABLE without leaking key",
		async (_name, mk) => {
			mockFetchFn.mockResolvedValueOnce(mk());
			const res = await GET(makeGet(""), ctx);
			expect(res.status).toBe(502);
			const text = await res.text();
			expect(text).not.toContain(ADMIN_KEY);
			expect(JSON.parse(text).error.code).toBe("UPSTREAM_UNAVAILABLE");
		},
	);

	it("enforces admin session (401) and CSRF origin (403) with no-store", async () => {
		mockResolveAdmin.mockReturnValueOnce(null);
		const unauth = await GET(makeGet(""), ctx);
		expect(unauth.status).toBe(401);
		expect(unauth.headers.get("Cache-Control")).toBe("no-store");

		const { validateOrigin } = await import("@/lib/csrf");
		vi.mocked(validateOrigin).mockReturnValueOnce(false);
		const csrf = await POST(
			makePost(JSON.stringify({ instanceId: "web-1", action: "clear" })),
			ctx,
		);
		expect(csrf.status).toBe(403);
		expect(csrf.headers.get("Cache-Control")).toBe("no-store");
		expect(mockFetchFn).not.toHaveBeenCalled();
	});
});

describe("POST /api/admin/memory-cache", () => {
	it("forwards valid flush mutation with 40s timeout and returns {data:{ok:true}} no-store", async () => {
		const timeout = vi.spyOn(AbortSignal, "timeout");
		try {
			mockFetchFn.mockResolvedValueOnce(upstreamJson(200, { data: { ok: true } }));
			const payload = JSON.stringify({ instanceId: "web-1", action: "flush" });
			const res = await POST(makePost(payload), ctx);
			expect(res.status).toBe(200);
			expect(res.headers.get("Cache-Control")).toBe("no-store");
			expect(await res.json()).toEqual({ data: { ok: true } });
			expect(timeout).toHaveBeenCalledWith(40_000);

			const [url, opts] = mockFetchFn.mock.calls[0] as [URL, RequestInit];
			expect(url.pathname).toBe("/api/internal/memory-cache");
			expect(opts.body).toBe(payload);
			const headers = opts.headers as Record<string, string>;
			expect(headers["X-Ellie-Memory-Key"]).toBe(ADMIN_KEY);
			expect(headers["Content-Type"]).toBe("application/json");
		} finally {
			timeout.mockRestore();
		}
	});

	it.each([
		JSON.stringify({ instanceId: "web-1", action: "nuke" }),
		JSON.stringify({ instanceId: "web-1", action: "clear", extra: 1 }),
		JSON.stringify({ instanceId: "bad id!", action: "clear" }),
		JSON.stringify({ instanceId: "web-1", action: "flush", family: "forum-read" }),
		JSON.stringify({ instanceId: "web-1", action: "clear", key: "k" }),
		"not json",
	])("rejects invalid body locally with 400 BAD_REQUEST: %s", async (body) => {
		const res = await POST(makePost(body), ctx);
		expect(res.status).toBe(400);
		expect(((await res.json()) as { error: { code: string } }).error.code).toBe("BAD_REQUEST");
		expect(mockFetchFn).not.toHaveBeenCalled();
	});

	it.each([
		[
			"upstream 409 conflict",
			409,
			{ error: { code: "INSTANCE_CONFLICT", message: "changed" } },
			409,
			"INSTANCE_CONFLICT",
		],
		["malformed 200 payload", 200, { data: { ok: "yes" } }, 502, "UPSTREAM_UNAVAILABLE"],
	] as const)("maps %s -> %d %s", async (_name, upStatus, upBody, expectedStatus, expectedCode) => {
		mockFetchFn.mockResolvedValueOnce(upstreamJson(upStatus, upBody));
		const res = await POST(makePost(JSON.stringify({ instanceId: "web-1", action: "flush" })), ctx);
		expect(res.status).toBe(expectedStatus);
		expect(((await res.json()) as { error: { code: string } }).error.code).toBe(expectedCode);
	});

	it("fails closed with 503 when not configured", async () => {
		Reflect.deleteProperty(process.env, "MEMORY_CACHE_ADMIN_KEY");
		const res = await POST(makePost(JSON.stringify({ instanceId: "web-1", action: "clear" })), ctx);
		expect(res.status).toBe(503);
		expect(mockFetchFn).not.toHaveBeenCalled();
	});
});
