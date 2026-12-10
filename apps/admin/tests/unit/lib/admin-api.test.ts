import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { AdminApiError, adminApi, adminApiAs } from "@/lib/admin-api";

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
let mockFetchFn: ReturnType<typeof vi.fn>;

function mockResponse(status: number, body: unknown) {
	mockFetchFn = vi.fn(() =>
		Promise.resolve(
			new Response(JSON.stringify(body), {
				status,
				headers: { "Content-Type": "application/json" },
			}),
		),
	);
	globalThis.fetch = mockFetchFn as never;
}

function lastCall() {
	const [url, opts] = mockFetchFn.mock.calls[0] as [string, RequestInit];
	return { url, opts, headers: (opts.headers ?? {}) as Record<string, string> };
}

beforeEach(() => {
	process.env.WORKER_API_URL = "https://worker.example.com/";
	process.env.ADMIN_API_KEY = "test-key-123";
	mockResponse(200, { data: { ok: true }, meta: { timestamp: 1, requestId: "r1" } });
});

afterEach(() => {
	globalThis.fetch = originalFetch;
	process.env.WORKER_API_URL = originalEnv.WORKER_API_URL;
	process.env.ADMIN_API_KEY = originalEnv.ADMIN_API_KEY;
});

describe("adminApi", () => {
	it("sends GET with X-API-Key, query params, and strips trailing slashes", async () => {
		process.env.WORKER_API_URL = "https://worker.example.com///";
		await adminApi.get("/api/admin/settings", { prefix: "general" });
		const { url, opts, headers } = lastCall();
		expect(url).toBe("https://worker.example.com/api/admin/settings?prefix=general");
		expect(opts.method).toBe("GET");
		expect(headers["X-API-Key"]).toBe("test-key-123");
	});

	it("returns raw Response and forwards API key + JSON body on raw()", async () => {
		expect(await adminApi.raw("GET", "/api/admin/export")).toBeInstanceOf(Response);
		mockFetchFn.mockClear();
		await adminApi.raw("POST", "/api/admin/import", { data: "x" });
		expect(lastCall().headers["X-API-Key"]).toBe("test-key-123");
		expect(lastCall().opts.body).toBe(JSON.stringify({ data: "x" }));
	});

	it("throws AdminApiError on non-ok and non-JSON responses", async () => {
		mockResponse(400, { error: { code: "BAD_REQUEST", message: "Invalid" } });
		await expect(adminApi.get("/api/fail")).rejects.toThrow(AdminApiError);

		mockFetchFn = vi.fn(() =>
			Promise.resolve(
				new Response("not json", { status: 200, headers: { "Content-Type": "text/plain" } }),
			),
		);
		globalThis.fetch = mockFetchFn as never;
		await expect(adminApi.get("/api/bad")).rejects.toThrow("Failed to parse");
	});

	it.each(["WORKER_API_URL", "ADMIN_API_KEY"] as const)("throws when %s is not set", async (k) => {
		process.env[k] = "";
		await expect(adminApi.get("/api/x")).rejects.toThrow(k);
	});
});

describe("adminApiAs", () => {
	const actor = { email: "alice@example.com", name: "Alice" };
	const reqWith = (headers: Record<string, string>) =>
		new Request("https://admin.example.com/api/admin/x", { headers });

	it.each(["POST", "PATCH", "PUT", "DELETE", "post"])(
		"injects actor headers and X-API-Key on %s",
		async (method) => {
			await adminApiAs(actor).raw(method, "/api/admin/users/1/ban", { reason: "spam" });
			const { headers } = lastCall();
			expect(headers["X-Admin-Actor-Email"]).toBe("alice@example.com");
			expect(headers["X-Admin-Actor-Name"]).toBe("Alice");
			expect(headers["X-API-Key"]).toBe("test-key-123");
		},
	);

	it.each(["GET", "HEAD"])("omits actor headers on %s", async (method) => {
		await adminApiAs(actor).raw(method, "/api/admin/users");
		const { headers } = lastCall();
		expect(headers["X-Admin-Actor-Email"]).toBeUndefined();
		expect(headers["X-Admin-Actor-Name"]).toBeUndefined();
	});

	it("merges extraHeaders and lets caller override actor headers", async () => {
		await adminApiAs(actor).raw("POST", "/api/admin/x", { a: 1 }, { "X-Custom": "yes" });
		expect(lastCall().headers["X-Custom"]).toBe("yes");
		expect(lastCall().headers["X-Admin-Actor-Email"]).toBe("alice@example.com");

		mockFetchFn.mockClear();
		await adminApiAs(actor).raw("POST", "/api/admin/x", null, {
			"X-Admin-Actor-Email": "override@example.com",
		});
		expect(lastCall().headers["X-Admin-Actor-Email"]).toBe("override@example.com");
		expect(lastCall().headers["X-Admin-Actor-Name"]).toBe("Alice");
	});

	type IpCase = [
		string,
		string,
		Record<string, string> | null,
		string | undefined,
		{ nodeEnv?: string; extra?: Record<string, string>; noActor?: boolean }?,
	];

	it.each<IpCase>([
		["CF-Connecting-IP on POST", "POST", { "CF-Connecting-IP": "203.0.113.7" }, "203.0.113.7"],
		[
			"CF-Connecting-IP on GET (no actor)",
			"GET",
			{ "CF-Connecting-IP": "203.0.113.8" },
			"203.0.113.8",
			{ noActor: true },
		],
		[
			"XFF first hop in non-prod",
			"PATCH",
			{ "X-Forwarded-For": "198.51.100.5, 10.0.0.1" },
			"198.51.100.5",
			{ nodeEnv: "test" },
		],
		[
			"XFF ignored in production (anti-spoof)",
			"POST",
			{ "X-Forwarded-For": "198.51.100.5, 10.0.0.1" },
			undefined,
			{ nodeEnv: "production" },
		],
		["no IP header on bound request", "POST", {}, undefined],
		["no bound request", "POST", null, undefined],
		[
			"caller extraHeaders override",
			"POST",
			{ "CF-Connecting-IP": "203.0.113.7" },
			"127.0.0.1",
			{ extra: { "X-Ellie-Client-IP": "127.0.0.1" } },
		],
	])("client IP propagation: %s", async (_name, method, reqHeaders, expectedIp, opts) => {
		const env = process.env as Record<string, string | undefined>;
		const prev = env.NODE_ENV;
		if (opts?.nodeEnv !== undefined) env.NODE_ENV = opts.nodeEnv;
		try {
			const req = reqHeaders === null ? undefined : reqWith(reqHeaders);
			await adminApiAs(actor, req).raw(method, "/api/admin/x", null, opts?.extra);
			const { headers } = lastCall();
			expect(headers["X-Ellie-Client-IP"]).toBe(expectedIp);
			if (opts?.noActor) expect(headers["X-Admin-Actor-Email"]).toBeUndefined();
		} finally {
			env.NODE_ENV = prev;
		}
	});
});
