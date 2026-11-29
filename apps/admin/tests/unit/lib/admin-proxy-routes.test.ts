import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/admin", () => ({ resolveAdmin: vi.fn() }));

import type { AdminInfo } from "@/lib/admin";
import { forwardAdminProxy, matchAdminProxyRoute } from "@/lib/admin-proxy-routes";

const ADMIN: AdminInfo = { sub: "1", email: "admin@example.com", name: "Admin" };
const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
let mockFetchFn: ReturnType<typeof vi.fn>;

beforeEach(() => {
	process.env.WORKER_API_URL = "https://worker.example.com";
	process.env.ADMIN_API_KEY = "admin-secret";
	mockFetchFn = vi.fn(() =>
		Promise.resolve(
			new Response(JSON.stringify({ data: { ok: true } }), {
				status: 200,
				headers: { "Content-Type": "application/json" },
			}),
		),
	);
	globalThis.fetch = mockFetchFn as never;
});

afterEach(() => {
	globalThis.fetch = originalFetch;
	process.env.WORKER_API_URL = originalEnv.WORKER_API_URL;
	process.env.ADMIN_API_KEY = originalEnv.ADMIN_API_KEY;
});

describe("matchAdminProxyRoute", () => {
	it("prioritizes static segments over :param at the same position", () => {
		const streak = matchAdminProxyRoute("PATCH", ["users", "42", "checkins", "streak"]);
		expect(streak?.pattern).toBe("users/:id/checkins/streak");

		const dateLocal = matchAdminProxyRoute("PATCH", ["users", "42", "checkins", "2026-10-01"]);
		expect(dateLocal?.pattern).toBe("users/:id/checkins/:dateLocal");

		const staff = matchAdminProxyRoute("GET", ["users", "staff"]);
		expect(staff?.pattern).toBe("users/staff");
	});

	it("rejects unknown paths, wrong methods, and unsafe segments", () => {
		expect(matchAdminProxyRoute("GET", [])).toBeNull();
		expect(matchAdminProxyRoute("DELETE", ["users", "42"])).toBeNull();
		expect(matchAdminProxyRoute("GET", ["non-existent"])).toBeNull();
		expect(matchAdminProxyRoute("GET", ["users", "..", "admin"])).toBeNull();
		expect(matchAdminProxyRoute("GET", ["users", ".", "profile"])).toBeNull();
		expect(matchAdminProxyRoute("GET", ["users", "a/b"])).toBeNull();
		expect(matchAdminProxyRoute("GET", ["users", "a\\b"])).toBeNull();
		expect(matchAdminProxyRoute("GET", ["users", "a%2Fb"])).toBeNull();
		expect(matchAdminProxyRoute("GET", ["users", ""])).toBeNull();
	});
});

describe("forwardAdminProxy", () => {
	it("returns 404 no-store when route is not in allowlist", async () => {
		const req = new Request("http://localhost/api/admin/unknown") as never;
		const res = await forwardAdminProxy(req, ADMIN, ["unknown"]);
		expect(res.status).toBe(404);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		const json = (await res.json()) as { error: { code: string } };
		expect(json.error.code).toBe("NOT_FOUND");
		expect(mockFetchFn).not.toHaveBeenCalled();
	});

	it("returns 400 when a required json body is malformed", async () => {
		const req = new Request("http://localhost/api/admin/users/42/ban", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: "{bad",
		}) as never;
		const res = await forwardAdminProxy(req, ADMIN, ["users", "42", "ban"]);
		expect(res.status).toBe(400);
		const json = (await res.json()) as { error: { code: string } };
		expect(json.error.code).toBe("BAD_REQUEST");
		expect(mockFetchFn).not.toHaveBeenCalled();
	});

	it("falls back to {} for optional-json routes with empty body", async () => {
		const req = new Request("http://localhost/api/admin/kv/refresh", {
			method: "POST",
		}) as never;
		const res = await forwardAdminProxy(req, ADMIN, ["kv", "refresh"]);
		expect(res.status).toBe(200);
		const [, opts] = mockFetchFn.mock.calls[0] as [string, RequestInit];
		expect(opts.body).toBe(JSON.stringify({}));
	});

	it("attaches Cache-Control: no-store, private on analytics/today/logins/list", async () => {
		mockFetchFn.mockResolvedValueOnce(
			new Response(JSON.stringify({ data: { rows: [] } }), {
				status: 200,
				headers: { "Content-Type": "application/json" },
			}),
		);
		const req = new Request(
			"http://localhost/api/admin/analytics/today/logins/list?page=2",
		) as never;
		const res = await forwardAdminProxy(req, ADMIN, ["analytics", "today", "logins", "list"]);
		expect(res.status).toBe(200);
		expect(res.headers.get("Cache-Control")).toBe("no-store, private");
		expect(res.headers.get("Content-Type")).toBe("application/json");
		const [url] = mockFetchFn.mock.calls[0] as [string, RequestInit];
		expect(url).toBe("https://worker.example.com/api/admin/analytics/today/logins/list?page=2");
	});

	it("strips query strings on routes without query enabled and encodes segments", async () => {
		const req = new Request("http://localhost/api/admin/users/42/nuke?ignored=1", {
			method: "POST",
		}) as never;
		const res = await forwardAdminProxy(req, ADMIN, ["users", "42", "nuke"]);
		expect(res.status).toBe(200);
		const [url, opts] = mockFetchFn.mock.calls[0] as [string, RequestInit];
		expect(url).toBe("https://worker.example.com/api/admin/users/42/nuke");
		expect(opts.body).toBeUndefined();
	});
});
