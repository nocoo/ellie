import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/admin", () => ({ resolveAdmin: vi.fn() }));
vi.mock("@/lib/csrf", () => ({
	validateOrigin: vi.fn(() => true),
	getAllowedOrigins: vi.fn(() => ["http://localhost:3000"]),
}));

import { GET, PATCH, POST } from "@/app/api/admin/[...path]/route";
import { auth } from "@/auth";
import type { AdminInfo } from "@/lib/admin";
import { resolveAdmin } from "@/lib/admin";
import { forwardAdminProxy, matchAdminProxyRoute } from "@/lib/admin-proxy-routes";

const mockAuth = auth as ReturnType<typeof vi.fn>;
const mockResolveAdmin = resolveAdmin as ReturnType<typeof vi.fn>;
const ADMIN: AdminInfo = { sub: "1", email: "alice@example.com", name: "Alice" };
const SECRET_SENTINEL = "MUST-NEVER-LEAK-IP-LOOKUP-KEY";
const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
let mockFetchFn: ReturnType<typeof vi.fn>;

const jsonRes = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function lastCall() {
	const [url, opts] = mockFetchFn.mock.calls[0] as [string, RequestInit];
	return { url, opts, headers: (opts.headers ?? {}) as Record<string, string> };
}

beforeEach(() => {
	process.env.WORKER_API_URL = "https://worker.example.com";
	process.env.ADMIN_API_KEY = "admin-secret";
	process.env.IP_LOOKUP_API_KEY = SECRET_SENTINEL;
	mockFetchFn = vi.fn(() => Promise.resolve(jsonRes({ data: { ok: true } })));
	globalThis.fetch = mockFetchFn as never;
	mockAuth.mockResolvedValue({ user: { email: ADMIN.email, name: ADMIN.name } });
	mockResolveAdmin.mockReturnValue(ADMIN);
});

afterEach(() => {
	globalThis.fetch = originalFetch;
	process.env.WORKER_API_URL = originalEnv.WORKER_API_URL;
	process.env.ADMIN_API_KEY = originalEnv.ADMIN_API_KEY;
	if (originalEnv.IP_LOOKUP_API_KEY === undefined) {
		Reflect.deleteProperty(process.env, "IP_LOOKUP_API_KEY");
	} else {
		process.env.IP_LOOKUP_API_KEY = originalEnv.IP_LOOKUP_API_KEY;
	}
});

describe("matchAdminProxyRoute", () => {
	it.each([
		["PATCH", ["users", "42", "checkins", "streak"], "users/:id/checkins/streak"],
		["PATCH", ["users", "42", "checkins", "2026-10-01"], "users/:id/checkins/:dateLocal"],
		["GET", ["users", "staff"], "users/staff"],
	] as const)("prioritizes static segment: %s %j -> %s", (method, segs, expected) => {
		expect(matchAdminProxyRoute(method, [...segs])?.pattern).toBe(expected);
	});

	it.each([
		["GET", []],
		["DELETE", ["users", "42"]],
		["GET", ["non-existent"]],
		["GET", ["users", "..", "admin"]],
		["GET", ["users", ".", "profile"]],
		["GET", ["users", "a/b"]],
		["GET", ["users", "a\\b"]],
		["GET", ["users", "a%2Fb"]],
		["GET", ["users", ""]],
	] as const)("rejects invalid route %s %j", (method, segs) => {
		expect(matchAdminProxyRoute(method, [...segs])).toBeNull();
	});
});

describe("forwardAdminProxy", () => {
	it("returns 404 no-store when route is not in allowlist", async () => {
		const res = await forwardAdminProxy(
			new Request("http://localhost/api/admin/unknown") as never,
			ADMIN,
			["unknown"],
		);
		expect(res.status).toBe(404);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		expect(((await res.json()) as { error: { code: string } }).error.code).toBe("NOT_FOUND");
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
		expect(((await res.json()) as { error: { code: string } }).error.code).toBe("BAD_REQUEST");
		expect(mockFetchFn).not.toHaveBeenCalled();
	});

	it("falls back to {} for optional-json routes with empty body", async () => {
		const req = new Request("http://localhost/api/admin/kv/refresh", { method: "POST" }) as never;
		const res = await forwardAdminProxy(req, ADMIN, ["kv", "refresh"]);
		expect(res.status).toBe(200);
		expect(lastCall().opts.body).toBe(JSON.stringify({}));
	});

	it("attaches Cache-Control: no-store, private on analytics/today/logins/list", async () => {
		mockFetchFn.mockResolvedValueOnce(jsonRes({ data: { rows: [] } }));
		const req = new Request(
			"http://localhost/api/admin/analytics/today/logins/list?page=2",
		) as never;
		const res = await forwardAdminProxy(req, ADMIN, ["analytics", "today", "logins", "list"]);
		expect(res.status).toBe(200);
		expect(res.headers.get("Cache-Control")).toBe("no-store, private");
		expect(res.headers.get("Content-Type")).toBe("application/json");
		expect(lastCall().url).toBe(
			"https://worker.example.com/api/admin/analytics/today/logins/list?page=2",
		);
	});

	it("strips query strings on routes without query enabled", async () => {
		const req = new Request("http://localhost/api/admin/users/42/nuke?ignored=1", {
			method: "POST",
		}) as never;
		const res = await forwardAdminProxy(req, ADMIN, ["users", "42", "nuke"]);
		expect(res.status).toBe(200);
		expect(lastCall().url).toBe("https://worker.example.com/api/admin/users/42/nuke");
		expect(lastCall().opts.body).toBeUndefined();
	});
});

describe("catch-all [...path] BFF wiring", () => {
	const ipReq = (qs: string, ip = "203.0.113.5") =>
		new Request(`http://localhost/api/admin/ip-lookup${qs}`, {
			method: "GET",
			headers: { origin: "http://localhost:3000", "x-forwarded-for": ip },
		}) as never;

	it("ip-lookup forwards ?ip, X-API-Key, X-Ellie-Client-IP, omits actor headers, returns envelope", async () => {
		mockFetchFn.mockResolvedValueOnce(
			jsonRes({
				data: {
					ip: "8.8.8.8",
					cached: false,
					normalized: { country: "US", countryIso2: "US", isp: null, asn: null },
					raw: { country: "US" },
					rawTruncated: false,
					fetchedAt: 1_700_000_000,
				},
			}),
		);
		const res = await GET(ipReq("?ip=8.8.8.8", "198.51.100.7"), {
			params: Promise.resolve({ path: ["ip-lookup"] }),
		});
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({ data: { ip: "8.8.8.8", cached: false } });
		expect(mockFetchFn).toHaveBeenCalledTimes(1);
		const { url, headers } = lastCall();
		expect(url).toBe("https://worker.example.com/api/admin/ip-lookup?ip=8.8.8.8");
		expect(headers["X-API-Key"]).toBe("admin-secret");
		expect(headers["X-Ellie-Client-IP"]).toBe("198.51.100.7");
		expect(headers["X-Admin-Actor-Email"]).toBeUndefined();
		expect(headers["X-Admin-Actor-Name"]).toBeUndefined();
	});

	it("ip-lookup never reads or forwards IP_LOOKUP_API_KEY in URL/headers/body", async () => {
		await GET(ipReq("?ip=1.1.1.1"), { params: Promise.resolve({ path: ["ip-lookup"] }) });
		const { url, opts, headers } = lastCall();
		const headersJson = JSON.stringify(headers);
		const bodyStr = typeof opts.body === "string" ? opts.body : "";
		expect(url).not.toContain(SECRET_SENTINEL);
		expect(headersJson).not.toContain(SECRET_SENTINEL);
		expect(headersJson).not.toContain("IP_LOOKUP_API_KEY");
		expect(headersJson).not.toContain("X-Api-Key");
		expect(bodyStr).not.toContain(SECRET_SENTINEL);
	});

	it("ip-lookup propagates worker error envelope and status", async () => {
		mockFetchFn.mockResolvedValueOnce(
			jsonRes({ error: { code: "INVALID_IP", details: { reason: "missing" } } }, 400),
		);
		const res = await GET(ipReq(""), { params: Promise.resolve({ path: ["ip-lookup"] }) });
		expect(res.status).toBe(400);
		expect(await res.json()).toEqual({
			error: { code: "INVALID_IP", details: { reason: "missing" } },
		});
	});

	it.each([
		["GET without query", GET, "GET", ["users", "42", "checkins"], "", undefined],
		[
			"GET with from/to query",
			GET,
			"GET",
			["users", "42", "checkins"],
			"?from=2026-04-01&to=2026-05-12",
			undefined,
		],
		[
			"PATCH :dateLocal",
			PATCH,
			"PATCH",
			["users", "42", "checkins", "2026-05-12"],
			"",
			{ checkedIn: true },
		],
		["PATCH streak", PATCH, "PATCH", ["users", "42", "checkins", "streak"], "", { streakDays: 7 }],
	] as const)("checkins route: %s", async (_name, handler, method, path, qs, body) => {
		const suffix = `${path.join("/")}${qs}`;
		const req = new Request(`http://localhost/api/admin/${suffix}`, {
			method,
			headers: { "Content-Type": "application/json", origin: "http://localhost:3000" },
			...(body ? { body: JSON.stringify(body) } : {}),
		}) as never;
		const res = await handler(req, { params: Promise.resolve({ path: [...path] }) });
		expect(res.status).toBe(200);
		const { url, opts } = lastCall();
		expect(url).toBe(`https://worker.example.com/api/admin/${suffix}`);
		expect(opts.method).toBe(method);
		expect(opts.body).toBe(body ? JSON.stringify(body) : undefined);
	});

	it("purge route forwards X-Admin-Actor-Email/Name, X-API-Key, and body via adminApiAs", async () => {
		mockFetchFn.mockResolvedValueOnce(jsonRes({ data: { purged: true } }));
		const req = new Request("http://localhost/api/admin/users/42/purge", {
			method: "POST",
			headers: { "Content-Type": "application/json", origin: "http://localhost:3000" },
			body: JSON.stringify({ confirm: "ok" }),
		}) as never;
		const res = await POST(req, { params: Promise.resolve({ path: ["users", "42", "purge"] }) });
		expect(res.status).toBe(200);
		expect(mockFetchFn).toHaveBeenCalledTimes(1);
		const { url, opts, headers } = lastCall();
		expect(url).toContain("/api/admin/users/42/purge");
		expect(headers["X-Admin-Actor-Email"]).toBe("alice@example.com");
		expect(headers["X-Admin-Actor-Name"]).toBe("Alice");
		expect(headers["X-API-Key"]).toBe("admin-secret");
		expect(opts.body).toBe(JSON.stringify({ confirm: "ok" }));
	});
});
