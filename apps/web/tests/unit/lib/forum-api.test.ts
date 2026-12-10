import { type PublicUser, UserStatus } from "@ellie/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ForumApiError, forumApi, publicUserToUser } from "@/lib/forum-api";

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
let mockFetchFn: ReturnType<typeof vi.fn>;

function jsonRes(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

function envelope(data: unknown, metaExtra: Record<string, unknown> = {}) {
	return { data, meta: { timestamp: 1, requestId: "r1", ...metaExtra } };
}

function lastCall(): [string, RequestInit, Record<string, string>] {
	const [url, opts] = mockFetchFn.mock.calls.at(-1) as [string, RequestInit];
	return [url, opts, (opts.headers ?? {}) as Record<string, string>];
}

function makePublicUser(overrides: Partial<PublicUser> = {}): PublicUser {
	return {
		id: 1,
		username: "admin",
		role: 1,
		regDate: 0,
		threads: 0,
		posts: 0,
		credits: 0,
		signature: "",
		groupTitle: "Admin",
		groupStars: 3,
		groupColor: "#f00",
		customTitle: "Administrator",
		digestPosts: 0,
		olTime: 0,
		lastActivity: 0,
		gender: 0,
		birthYear: 0,
		birthMonth: 0,
		birthDay: 0,
		resideProvince: "",
		resideCity: "",
		graduateSchool: "",
		bio: "",
		interest: "",
		qq: "",
		site: "",
		campus: "",
		avatarPath: "",
		checkin: null,
		...overrides,
	};
}

beforeEach(() => {
	process.env.WORKER_API_URL = "https://worker.example.com";
	process.env.FORUM_API_KEY = "test-forum-key";
	mockFetchFn = vi.fn(() => Promise.resolve(jsonRes(envelope({ ok: true }))));
	globalThis.fetch = mockFetchFn as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = originalFetch;
	process.env.WORKER_API_URL = originalEnv.WORKER_API_URL;
	process.env.FORUM_API_KEY = originalEnv.FORUM_API_KEY;
});

describe("ForumApiError", () => {
	it("constructs from structured data, flat args, and details", () => {
		const structured = new ForumApiError(404, { code: "NOT_FOUND", message: "User not found" });
		expect(structured).toBeInstanceOf(ForumApiError);
		expect(structured).toBeInstanceOf(Error);
		expect(structured).toMatchObject({
			name: "ForumApiError",
			status: 404,
			code: "NOT_FOUND",
			message: "User not found",
		});

		const flat = new ForumApiError(500, "INTERNAL", "Server error");
		expect(flat).toBeInstanceOf(ForumApiError);
		expect(flat).toMatchObject({ status: 500, code: "INTERNAL", message: "Server error" });

		const detailed = new ForumApiError(400, {
			code: "VALIDATION",
			message: "Bad request",
			details: { field: "email" },
		});
		expect(detailed.details).toEqual({ field: "email" });
	});
});

describe("forumApi request construction", () => {
	it("sends GET with X-API-Key, cache: no-store, no body/Content-Type, and stripped base URL", async () => {
		process.env.WORKER_API_URL = "https://worker.example.com///";
		await forumApi.get("/api/v1/stats");

		expect(mockFetchFn).toHaveBeenCalledTimes(1);
		const [url, opts, headers] = lastCall();
		expect(url).toBe("https://worker.example.com/api/v1/stats");
		expect(opts.method).toBe("GET");
		expect(opts.cache).toBe("no-store");
		expect(opts.body).toBeUndefined();
		expect(headers["X-API-Key"]).toBe("test-forum-key");
		expect(headers["Content-Type"]).toBeUndefined();
	});

	it("serializes searchParams (numbers, strings, booleans, revalidate key) and skips nullish/empty", async () => {
		await forumApi.get("/api/v1/users", {
			page: 2,
			limit: 20,
			search: "test",
			pinned: true,
			revalidate: "1",
			missing: undefined,
			nil: null,
			empty: "",
		});

		const [url, opts] = lastCall();
		const sp = new URL(url).searchParams;
		expect(sp.get("page")).toBe("2");
		expect(sp.get("limit")).toBe("20");
		expect(sp.get("search")).toBe("test");
		expect(sp.get("pinned")).toBe("true");
		expect(sp.get("revalidate")).toBe("1");
		expect(sp.has("missing")).toBe(false);
		expect(sp.has("nil")).toBe(false);
		expect(sp.has("empty")).toBe(false);
		expect(opts.cache).toBe("no-store");
		expect((opts as Record<string, unknown>).next).toBeUndefined();
	});

	it.each<[string, Record<string, string> | undefined, "metadata" | "prefetch"]>([
		["/api/v1/threads/1", undefined, "metadata"],
		["/api/v1/settings", { key: "test" }, "prefetch"],
	])("sets X-Ellie-Read-Purpose=%s without adding next cache config", async (path, params, rp) => {
		await forumApi.get(path, params, { readPurpose: rp });
		const [url, opts, headers] = lastCall();
		if (params?.key) expect(new URL(url).searchParams.get("key")).toBe(params.key);
		expect(opts.cache).toBe("no-store");
		expect((opts as Record<string, unknown>).next).toBeUndefined();
		expect(headers["X-Ellie-Read-Purpose"]).toBe(rp);
	});

	it("sets Content-Type only when POST has a body", async () => {
		await forumApi.post("/api/v1/posts", { title: "Hello" });
		const [, withBodyOpts, withBodyHeaders] = lastCall();
		expect(withBodyHeaders["Content-Type"]).toBe("application/json");
		expect(withBodyOpts.body).toBe(JSON.stringify({ title: "Hello" }));

		await forumApi.post("/api/v1/action");
		const [, noBodyOpts, noBodyHeaders] = lastCall();
		expect(noBodyOpts.body).toBeUndefined();
		expect(noBodyHeaders["Content-Type"]).toBeUndefined();
	});
});

describe("forumApi methods & response envelopes", () => {
	it.each<
		[
			string,
			() => Promise<unknown>,
			{
				method: string;
				urlPart?: string;
				auth?: string;
				ip?: string;
				body?: unknown;
				contentType?: string;
			},
		]
	>([
		["get", () => forumApi.get("/api/v1/stats"), { method: "GET" }],
		["getAll", () => forumApi.getAll("/api/v1/tags"), { method: "GET" }],
		[
			"post",
			() => forumApi.post("/api/v1/posts", { title: "New" }),
			{ method: "POST", body: { title: "New" }, contentType: "application/json" },
		],
		[
			"postAuth",
			() => forumApi.postAuth("/api/v1/like", { postId: 1 }, "token-abc"),
			{
				method: "POST",
				auth: "Bearer token-abc",
				body: { postId: 1 },
				contentType: "application/json",
			},
		],
		[
			"postWithIP",
			() => forumApi.postWithIP("/api/v1/auth/login", { user: "a" }, "1.2.3.4"),
			{ method: "POST", ip: "1.2.3.4", body: { user: "a" } },
		],
		[
			"getWithIP",
			() => forumApi.getWithIP("/api/v1/auth/check-username", { username: "bob" }, "5.6.7.8"),
			{ method: "GET", urlPart: "username=bob", ip: "5.6.7.8" },
		],
		[
			"patchAuth",
			() => forumApi.patchAuth("/api/v1/users/me", { name: "new" }, "jwt-123"),
			{ method: "PATCH", auth: "Bearer jwt-123", body: { name: "new" } },
		],
		[
			"getAuth",
			() => forumApi.getAuth("/api/v1/auth/me", "jwt-abc", { detail: "full" }),
			{ method: "GET", urlPart: "detail=full", auth: "Bearer jwt-abc" },
		],
		[
			"deleteAuth",
			() => forumApi.deleteAuth("/api/v1/posts/1", { reason: "spam" }, "jwt-456"),
			{ method: "DELETE", auth: "Bearer jwt-456", body: { reason: "spam" } },
		],
	])("%s builds expected request and parses envelope", async (_name, invoke, expected) => {
		mockFetchFn.mockResolvedValueOnce(
			jsonRes(envelope({ ok: 1 }, { timestamp: 123, requestId: "abc" })),
		);
		const res = (await invoke()) as {
			data: unknown;
			meta: { timestamp: number; requestId: string };
		};
		expect(res.data).toEqual({ ok: 1 });
		expect(res.meta).toMatchObject({ timestamp: 123, requestId: "abc" });

		const [url, opts, headers] = lastCall();
		expect(opts.method).toBe(expected.method);
		if (expected.urlPart) expect(url).toContain(expected.urlPart);
		if (expected.auth) expect(headers.Authorization).toBe(expected.auth);
		if (expected.ip) expect(headers["X-Ellie-Client-IP"]).toBe(expected.ip);
		if (expected.contentType) expect(headers["Content-Type"]).toBe(expected.contentType);
		if (expected.body !== undefined) expect(opts.body).toBe(JSON.stringify(expected.body));
	});

	it("parses getCursor (present, null, missing nextCursor) and getPage envelopes", async () => {
		for (const [metaExtra, expectedCursor] of [
			[{ nextCursor: "cursor123" }, "cursor123"],
			[{ nextCursor: null }, null],
			[{}, null],
		] as const) {
			mockFetchFn.mockResolvedValueOnce(jsonRes(envelope([{ id: 1 }], metaExtra)));
			const res = await forumApi.getCursor<{ id: number }>("/api/v1/threads");
			expect(res.data).toEqual([{ id: 1 }]);
			expect(res.meta.nextCursor).toBe(expectedCursor);
		}

		mockFetchFn.mockResolvedValueOnce(
			jsonRes(envelope([{ id: 1 }, { id: 2 }], { total: 50, page: 1, limit: 20, pages: 3 })),
		);
		const pageRes = await forumApi.getPage<{ id: number }>("/api/v1/users");
		expect(pageRes.data).toEqual([{ id: 1 }, { id: 2 }]);
		expect(pageRes.meta).toMatchObject({ total: 50, page: 1, limit: 20, pages: 3 });
	});
});

describe("forumApi error handling & env validation", () => {
	it.each<[string, () => Response, Record<string, unknown>]>([
		[
			"4xx JSON error",
			() => jsonRes({ error: { code: "NOT_FOUND", message: "Post not found" } }, 404),
			{ status: 404, code: "NOT_FOUND", message: "Post not found" },
		],
		[
			"4xx with details",
			() =>
				jsonRes(
					{ error: { code: "INVALID_BODY", message: "Bad request", details: { field: "title" } } },
					400,
				),
			{ status: 400, code: "INVALID_BODY", details: { field: "title" } },
		],
		["500 empty body", () => new Response("", { status: 500 }), { status: 500, code: "UNKNOWN" }],
		["503 empty body", () => new Response("", { status: 503 }), { status: 503, code: "UNKNOWN" }],
		[
			"200 invalid JSON",
			() => new Response("not json at all", { status: 200 }),
			{ code: "PARSE_ERROR" },
		],
	])("throws ForumApiError on %s", async (_label, makeRes, expected) => {
		mockFetchFn.mockResolvedValueOnce(makeRes());
		const err = await forumApi.get("/api/v1/stats").catch((e) => e);
		expect(err).toBeInstanceOf(ForumApiError);
		expect(err).toMatchObject(expected);
		if (expected.code === "PARSE_ERROR") {
			expect(err.message).toContain("Failed to parse Worker response");
			expect(err.message).toContain("not json at all");
		}
	});

	it("preserves rawBody on flat EMAIL_NOT_VERIFIED payload (docs/17 §5.4)", async () => {
		const flat = {
			error: "EMAIL_NOT_VERIFIED",
			message: "请先验证邮箱后再发布或回复内容。",
			dialog: { title: "需要验证邮箱", body: "x", cta_label: "去验证邮箱", cta_variant: "primary" },
			redirect_to: "/me#email",
		};
		mockFetchFn.mockResolvedValueOnce(jsonRes(flat, 403));

		const err = (await forumApi.post("/api/v1/threads", { x: 1 }).catch((e) => e)) as ForumApiError;
		expect(err).toBeInstanceOf(ForumApiError);
		expect(err).toMatchObject({
			status: 403,
			code: "EMAIL_NOT_VERIFIED",
			message: flat.message,
			rawBody: flat,
		});
	});

	it.each<[string, "WORKER_API_URL" | "FORUM_API_KEY"]>([
		["WORKER_API_URL", "WORKER_API_URL"],
		["FORUM_API_KEY", "FORUM_API_KEY"],
	])("throws when %s is unset", async (needle, envKey) => {
		process.env[envKey] = "";
		await expect(forumApi.get("/api/v1/stats")).rejects.toThrow(needle);
	});
});

describe("publicUserToUser", () => {
	it("preserves PublicUser fields and fills safe User-only defaults", () => {
		const rich = publicUserToUser(
			makePublicUser({
				id: 42,
				username: "testuser",
				role: 0,
				regDate: 1700000000,
				campus: "四平路校区",
				checkin: {
					totalDays: 365,
					monthDays: 28,
					streakDays: 90,
					lastCheckinAt: 1700001000,
					level: { minDays: 365, level: 9, label: "以坛为家II" },
				},
			}),
		);
		expect(rich).toMatchObject({
			id: 42,
			username: "testuser",
			avatarPath: "",
			role: 0,
			regDate: 1700000000,
			campus: "四平路校区",
			email: "",
			status: UserStatus.Active,
			lastLogin: 0,
		});
		expect(rich.checkin?.totalDays).toBe(365);
		expect(rich.checkin?.level?.label).toBe("以坛为家II");

		const minimal = publicUserToUser(makePublicUser());
		expect(minimal).toMatchObject({
			username: "admin",
			groupTitle: "Admin",
			customTitle: "Administrator",
			campus: "",
			checkin: null,
		});
	});
});

describe("forumApi bounded & variable-size read-only POST", () => {
	it("postRead sets an AbortSignal deadline and bearer header while post leaves signal unset", async () => {
		await forumApi.postRead("/api/v1/home/context", { includeDisplay: true }, "jwt");
		const [, readOpts, readHeaders] = lastCall();
		expect(readOpts.method).toBe("POST");
		expect(readOpts.signal).toBeInstanceOf(AbortSignal);
		expect(readHeaders).toMatchObject({ Authorization: "Bearer jwt" });

		await forumApi.post("/api/v1/threads", {});
		expect(lastCall()[1].signal).toBeUndefined();
	});

	it("postRead rejects oversized/malformed envelopes and preserves 401 errors", async () => {
		for (const body of [{ data: "x".repeat(2 * 1024 * 1024) }, {}, null, []]) {
			mockFetchFn.mockResolvedValueOnce(jsonRes(body));
			await expect(forumApi.postRead("/api/v1/home/context", {})).rejects.toMatchObject({
				code: "PARSE_ERROR",
			});
		}

		mockFetchFn.mockResolvedValueOnce(
			jsonRes({ error: { code: "UNAUTHORIZED", message: "Unauthorized" } }, 401),
		);
		await expect(forumApi.postRead("/api/v1/home/context", {})).rejects.toMatchObject({
			status: 401,
			code: "UNAUTHORIZED",
		});
	});

	it("variable-size post/postAuth forwards explicit signal, allows >2MB bodies, and aborts stalled streams", async () => {
		const signal = new AbortController().signal;
		await forumApi.post("/api/v1/threads/context", {}, signal);
		await forumApi.postAuth("/api/v1/threads/context", {}, "jwt", undefined, signal);
		for (const call of mockFetchFn.mock.calls) {
			expect((call as [string, RequestInit])[1].signal).toBe(signal);
		}
		expect(lastCall()[2]).toMatchObject({ Authorization: "Bearer jwt" });

		const content = "x".repeat(2 * 1024 * 1024 + 1);
		mockFetchFn.mockResolvedValueOnce(jsonRes({ data: { content } }));
		const large = await forumApi.post<{ content: string }>(
			"/api/v1/threads/context",
			{},
			new AbortController().signal,
		);
		expect(large.data.content).toBe(content);

		const controller = new AbortController();
		mockFetchFn.mockImplementationOnce((_url: string, options: RequestInit) => {
			const stream = new ReadableStream({
				start(body) {
					body.enqueue(new TextEncoder().encode('{"data":'));
					options.signal?.addEventListener("abort", () => body.error(options.signal?.reason), {
						once: true,
					});
				},
			});
			return Promise.resolve(new Response(stream));
		});
		const pending = forumApi.post("/api/v1/threads/context", {}, controller.signal);
		const assertion = expect(pending).rejects.toMatchObject({ name: "AbortError" });
		await Promise.resolve();
		controller.abort();
		await assertion;
	});
});
