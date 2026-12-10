import { EMAIL_NOT_VERIFIED_PAYLOAD } from "@ellie/types";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ForumApiError } from "@/lib/forum-api";
import { proxyRoute } from "@/lib/forum-route-proxy";

const getMock = vi.fn();
const getAllMock = vi.fn();
const getAuthMock = vi.fn();
const postAuthMock = vi.fn();
const patchAuthMock = vi.fn();
const deleteAuthMock = vi.fn();
const getWorkerJwtMock = vi.fn();
const authPatchMock = vi.fn();
const validateOriginMock = vi.fn();

vi.mock("@/lib/forum-api", async () => {
	const actual = await vi.importActual<typeof import("@/lib/forum-api")>("@/lib/forum-api");
	return {
		...actual,
		forumApi: {
			get: (...args: unknown[]) => getMock(...args),
			getAll: (...args: unknown[]) => getAllMock(...args),
			getAuth: (...args: unknown[]) => getAuthMock(...args),
			postAuth: (...args: unknown[]) => postAuthMock(...args),
			patchAuth: (...args: unknown[]) => patchAuthMock(...args),
			deleteAuth: (...args: unknown[]) => deleteAuthMock(...args),
		},
	};
});

vi.mock("@/lib/forum-auth", () => ({
	getWorkerJwt: () => getWorkerJwtMock(),
	authPatch: (...args: unknown[]) => authPatchMock(...args),
}));

vi.mock("@/lib/csrf", async () => {
	const actual = await vi.importActual<typeof import("@/lib/csrf")>("@/lib/csrf");
	return { ...actual, validateOrigin: (req: Request) => validateOriginMock(req) };
});

vi.mock("@/lib/client-ip", () => ({ extractClientIp: () => "" }));

const emptyClient = { ip: undefined, userAgent: undefined };
const BASE = "https://web.example.com/api/v1";

function makeReq(
	path: string,
	init: { method?: string; body?: unknown; rawBody?: string; origin?: string | null } = {},
): NextRequest {
	const headers: Record<string, string> = {};
	if (init.body !== undefined || init.rawBody !== undefined) {
		headers["Content-Type"] = "application/json";
	}
	if (init.origin !== null) headers.Origin = init.origin ?? "https://web.example.com";
	return new NextRequest(`${BASE}${path}`, {
		method: init.method ?? "GET",
		headers,
		body: init.rawBody ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
	});
}

function paramsFor<P>(p: P): { params: Promise<P> } {
	return { params: Promise.resolve(p) };
}

beforeEach(() => {
	for (const fn of [
		getMock,
		getAllMock,
		getAuthMock,
		postAuthMock,
		patchAuthMock,
		deleteAuthMock,
		getWorkerJwtMock,
		authPatchMock,
		validateOriginMock,
	]) {
		fn.mockReset();
	}
	validateOriginMock.mockReturnValue(true);
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("proxyRoute option validation", () => {
	it.each<[string, Parameters<typeof proxyRoute>[0], RegExp]>([
		[
			"GET with body",
			{ method: "GET", path: () => "/x", body: "json" },
			/GET handlers must not declare a body/,
		],
		["POST without body", { method: "POST", path: () => "/x" }, /POST handlers must declare body/],
		[
			"POST with query",
			{ method: "POST", path: () => "/x", body: "json", query: "passthrough" },
			/query is only valid for GET/,
		],
		[
			"POST with auth: none",
			{ method: "POST", path: () => "/x", body: "json", auth: "none" },
			/auth: "none" is only supported for GET/,
		],
		[
			"POST with read",
			{ method: "POST", path: () => "/messages", body: "json", read: async () => ({}) },
			/read is only valid for GET/,
		],
		[
			"POST with auth: optional",
			{ method: "POST", path: () => "/x", body: "empty", auth: "optional" },
			/auth: "optional" is only supported for GET/,
		],
		[
			"POST with auth: patch",
			{ method: "POST", path: () => "/x", body: "empty", auth: "patch" },
			/auth: "patch" is only supported for PATCH/,
		],
		[
			"POST with auth: custom without perform/read",
			{ method: "POST", path: () => "/x", body: "empty", auth: "custom" },
			/auth: "custom" requires a perform or read handler/,
		],
	])("rejects %s", (_label, opts, errRe) => {
		expect(() => proxyRoute(opts)).toThrow(errRe);
	});
});

describe("CSRF gate", () => {
	it("rejects mutating requests on bad origin before auth/dispatch", async () => {
		validateOriginMock.mockReturnValue(false);
		const handler = proxyRoute<Record<string, never>>({
			method: "POST",
			path: () => "/threads",
			body: "json",
		});
		const res = await handler(
			makeReq("/threads", { method: "POST", body: { title: "t" }, origin: null }),
			paramsFor({}),
		);
		expect(res.status).toBe(403);
		expect(await res.json()).toEqual({
			error: { code: "CSRF_REJECTED", message: "Origin not allowed" },
		});
		expect(getWorkerJwtMock).not.toHaveBeenCalled();
		expect(postAuthMock).not.toHaveBeenCalled();
	});

	it.each<[string, Parameters<typeof proxyRoute>[0], number]>([
		["GET default (auto) allows bad origin", { method: "GET", path: () => "/forums" }, 200],
		[
			"GET csrf: always rejects bad origin",
			{ method: "GET", path: () => "/forums", csrf: "always" },
			403,
		],
		[
			"POST csrf: never allows bad origin",
			{ method: "POST", path: () => "/x", body: "json", csrf: "never" },
			200,
		],
	])("%s -> %d", async (_label, opts, status) => {
		validateOriginMock.mockReturnValue(false);
		getWorkerJwtMock.mockResolvedValue("jwt-x");
		getAuthMock.mockResolvedValue({ ok: true });
		postAuthMock.mockResolvedValue({ ok: true });

		const handler = proxyRoute(opts);
		const req = makeReq("/x", {
			method: opts.method,
			body: opts.method === "POST" ? {} : undefined,
			origin: null,
		});
		expect((await handler(req, paramsFor({}))).status).toBe(status);
	});
});

describe("auth modes", () => {
	it("returns 401 when required JWT is null and 500 when getWorkerJwt throws", async () => {
		const handler = proxyRoute<Record<string, never>>({
			method: "POST",
			path: () => "/x",
			body: "empty",
		});

		getWorkerJwtMock.mockResolvedValueOnce(null);
		const unauth = await handler(makeReq("/x", { method: "POST", body: {} }), paramsFor({}));
		expect(unauth.status).toBe(401);
		expect(await unauth.json()).toEqual({
			error: { code: "NOT_AUTHENTICATED", message: "Not authenticated" },
		});
		expect(postAuthMock).not.toHaveBeenCalled();

		const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		getWorkerJwtMock.mockRejectedValueOnce(new Error("session blew up"));
		const failed = await handler(makeReq("/x", { method: "POST", body: {} }), paramsFor({}));
		expect(failed.status).toBe(500);
		expect(await failed.json()).toEqual({
			error: { code: "INTERNAL_ERROR", message: "Internal server error" },
		});
		expect(errSpy).toHaveBeenCalled();
	});

	it("dispatches auth: none via forumApi.get and auth: required GET via forumApi.getAuth", async () => {
		getMock.mockResolvedValue({ public: true });
		const pubHandler = proxyRoute({ method: "GET", path: () => "/public", auth: "none" });
		const pubRes = await pubHandler(makeReq("/public"), paramsFor({}));
		expect(pubRes.status).toBe(200);
		expect(await pubRes.json()).toEqual({ public: true });
		expect(getWorkerJwtMock).not.toHaveBeenCalled();
		expect(getAuthMock).not.toHaveBeenCalled();
		expect(getMock).toHaveBeenCalledWith("/public", undefined);

		getWorkerJwtMock.mockResolvedValue("jwt-abc");
		getAuthMock.mockResolvedValue({ data: 1 });
		const authHandler = proxyRoute({ method: "GET", path: () => "/me" });
		expect((await authHandler(makeReq("/me"), paramsFor({}))).status).toBe(200);
		expect(getAuthMock).toHaveBeenCalledWith("/me", "jwt-abc", undefined, emptyClient);
	});

	it("auth: optional falls back to getAll on error and auth: patch handles 401 + onSuccess", async () => {
		getAllMock.mockResolvedValue({ data: [] });
		getWorkerJwtMock.mockRejectedValue(new Error("cookie error"));
		const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
		const optHandler = proxyRoute({
			method: "GET",
			path: () => "/forums",
			auth: "optional",
			getAllOnPublic: true,
			query: "none",
		});
		expect((await optHandler(new Request(`${BASE}/forums`))).status).toBe(200);
		expect(getAllMock).toHaveBeenCalledWith("/forums");
		expect(warnSpy).toHaveBeenCalled();

		const onSuccess = vi.fn();
		const patchHandler = proxyRoute({
			method: "PATCH",
			path: () => "/users/me",
			auth: "patch",
			body: "json",
			onSuccess,
		});
		authPatchMock.mockResolvedValueOnce({ error: "NOT_AUTHENTICATED" });
		expect(
			(await patchHandler(makeReq("/users/me", { method: "PATCH", body: { bio: "hi" } }))).status,
		).toBe(401);
		expect(onSuccess).not.toHaveBeenCalled();

		authPatchMock.mockResolvedValueOnce({ data: { id: 1 }, meta: { requestId: "r1" } });
		expect(
			(await patchHandler(makeReq("/users/me", { method: "PATCH", body: { bio: "hi" } }))).status,
		).toBe(200);
		expect(onSuccess).toHaveBeenCalledTimes(1);
	});
});

describe("body, query, status, and error handling", () => {
	it("forwards json/empty/none bodies across POST/PATCH/DELETE and rejects invalid JSON with 400", async () => {
		getWorkerJwtMock.mockResolvedValue("jwt-x");
		postAuthMock.mockResolvedValue({ ok: true });
		patchAuthMock.mockResolvedValue({ updated: true });
		deleteAuthMock.mockResolvedValue({ removed: true });

		const postJson = proxyRoute({ method: "POST", path: () => "/threads", body: "json" });
		expect(
			(
				await postJson(
					makeReq("/threads", { method: "POST", body: { title: "hello" } }),
					paramsFor({}),
				)
			).status,
		).toBe(200);
		expect(postAuthMock).toHaveBeenCalledWith("/threads", { title: "hello" }, "jwt-x", emptyClient);

		const patchJson = proxyRoute<{ id: string }>({
			method: "PATCH",
			path: (p) => `/threads/${p.id}`,
			body: "json",
		});
		expect(
			(
				await patchJson(
					makeReq("/threads/42", { method: "PATCH", body: { title: "renamed" } }),
					paramsFor({ id: "42" }),
				)
			).status,
		).toBe(200);
		expect(patchAuthMock).toHaveBeenCalledWith(
			"/threads/42",
			{ title: "renamed" },
			"jwt-x",
			emptyClient,
		);

		const postEmpty = proxyRoute({ method: "POST", path: () => "/checkin", body: "empty" });
		await postEmpty(makeReq("/checkin", { method: "POST", body: { junk: 1 } }), paramsFor({}));
		expect(postAuthMock).toHaveBeenLastCalledWith("/checkin", {}, "jwt-x", emptyClient);

		const delEmpty = proxyRoute<{ id: string }>({
			method: "DELETE",
			path: (p) => `/threads/${p.id}`,
			body: "empty",
		});
		await delEmpty(makeReq("/threads/9", { method: "DELETE" }), paramsFor({ id: "9" }));
		expect(deleteAuthMock).toHaveBeenCalledWith("/threads/9", {}, "jwt-x", emptyClient);

		deleteAuthMock.mockResolvedValueOnce(undefined);
		const delNoContent = proxyRoute<{ id: string }>({
			method: "DELETE",
			path: (p) => `/messages/${p.id}`,
			body: "none",
			noContent: true,
		});
		const noContentRes = await delNoContent(
			makeReq("/messages/7", { method: "DELETE" }),
			paramsFor({ id: "7" }),
		);
		expect(noContentRes.status).toBe(204);
		expect(await noContentRes.text()).toBe("");
		expect(deleteAuthMock).toHaveBeenLastCalledWith("/messages/7", undefined, "jwt-x", emptyClient);

		postAuthMock.mockClear();
		const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		const badRes = await postJson(
			makeReq("/threads", { method: "POST", rawBody: "{ not json" }),
			paramsFor({}),
		);
		expect(badRes.status).toBe(400);
		expect(await badRes.json()).toEqual({
			error: { code: "BAD_REQUEST", message: "Invalid request body" },
		});
		expect(postAuthMock).not.toHaveBeenCalled();
		expect(errSpy).toHaveBeenCalled();
	});

	it.each<
		[string, Parameters<typeof proxyRoute>[0]["query"], string, Record<string, string> | undefined]
	>([
		[
			"default passthrough",
			undefined,
			"/threads?cursor=abc&limit=20",
			{ cursor: "abc", limit: "20" },
		],
		["empty search", undefined, "/threads", undefined],
		["allowlist", ["cursor"], "/threads?cursor=abc&limit=20&secret=oops", { cursor: "abc" }],
		["none", "none", "/threads?cursor=abc", undefined],
	])("query strategy %s", async (_label, query, path, expectedQuery) => {
		getWorkerJwtMock.mockResolvedValue("jwt-x");
		getAuthMock.mockResolvedValue({ list: [] });
		const handler = proxyRoute({ method: "GET", path: () => "/threads", query });
		await handler(makeReq(path), paramsFor({}));
		expect(getAuthMock).toHaveBeenCalledWith("/threads", "jwt-x", expectedQuery, emptyClient);
	});

	it("supports omitClientOnGet, validateRequest, and custom successStatus", async () => {
		getWorkerJwtMock.mockResolvedValue("jwt-x");
		getAuthMock.mockResolvedValue({ data: [] });
		const validated = proxyRoute({
			method: "GET",
			path: () => "/post-comments",
			query: ["postId", "limit"],
			omitClientOnGet: true,
			validateRequest: (req) =>
				new URL(req.url).searchParams.get("postId")
					? null
					: NextResponse.json({ error: { code: "INVALID_REQUEST" } }, { status: 400 }),
		});
		expect((await validated(new Request(`${BASE}/post-comments`))).status).toBe(400);
		expect((await validated(new Request(`${BASE}/post-comments?postId=5`))).status).toBe(200);
		expect(getAuthMock).toHaveBeenCalledWith("/post-comments", "jwt-x", { postId: "5" });

		postAuthMock.mockResolvedValue({ id: "t-1" });
		const createHandler = proxyRoute({
			method: "POST",
			path: () => "/threads",
			body: "json",
			successStatus: 201,
		});
		const created = await createHandler(
			makeReq("/threads", { method: "POST", body: { title: "t" } }),
			paramsFor({}),
		);
		expect(created.status).toBe(201);
		expect(await created.json()).toEqual({ id: "t-1" });
	});

	it("forwards wrapped ForumApiError, flat EMAIL_NOT_VERIFIED payload, and 500 on unknown errors", async () => {
		getWorkerJwtMock.mockResolvedValue("jwt-x");
		const handler = proxyRoute({ method: "POST", path: () => "/x", body: "empty" });

		postAuthMock.mockRejectedValueOnce(
			new ForumApiError(409, { code: "DISPLAY_NAME_TAKEN", message: "Already used" }),
		);
		const conflict = await handler(makeReq("/x", { method: "POST", body: {} }), paramsFor({}));
		expect(conflict.status).toBe(409);
		expect(await conflict.json()).toEqual({
			error: { code: "DISPLAY_NAME_TAKEN", message: "Already used" },
		});

		const flatErr = new ForumApiError(403, {
			code: "EMAIL_NOT_VERIFIED",
			message: EMAIL_NOT_VERIFIED_PAYLOAD.message,
		});
		flatErr.rawBody = EMAIL_NOT_VERIFIED_PAYLOAD;
		postAuthMock.mockRejectedValueOnce(flatErr);
		const unverified = await handler(makeReq("/x", { method: "POST", body: {} }), paramsFor({}));
		expect(unverified.status).toBe(403);
		expect(await unverified.json()).toEqual(EMAIL_NOT_VERIFIED_PAYLOAD);

		const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		postAuthMock.mockRejectedValueOnce(new Error("boom"));
		const crash = await handler(makeReq("/x", { method: "POST", body: {} }), paramsFor({}));
		expect(crash.status).toBe(500);
		expect(await crash.json()).toEqual({
			error: { code: "INTERNAL_ERROR", message: "Internal server error" },
		});
		expect(errSpy).toHaveBeenCalled();
	});
});
