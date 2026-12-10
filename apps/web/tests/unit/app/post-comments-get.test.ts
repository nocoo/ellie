import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ForumApiError } from "@/lib/forum-api";

const getMock = vi.fn();
const getAuthMock = vi.fn();
const getJwtMock = vi.fn();
vi.mock("@/lib/forum-auth", () => ({ getWorkerJwt: () => getJwtMock() }));

vi.mock("@/lib/forum-api", async () => {
	const actual = await vi.importActual<typeof import("@/lib/forum-api")>("@/lib/forum-api");
	return {
		...actual,
		forumApi: {
			get: (...args: unknown[]) => getMock(...args),
			getAuth: (...args: unknown[]) => getAuthMock(...args),
		},
	};
});

beforeEach(() => {
	getMock.mockReset();
	getAuthMock.mockReset();
	getJwtMock.mockReset().mockResolvedValue(null);
});

afterEach(() => {
	vi.resetModules();
});

function makeGetRequest(url: string): Request {
	return new Request(url, { method: "GET" });
}

const commentsCtx = { params: Promise.resolve({ path: ["post-comments"] }) };

describe("GET /api/v1/post-comments", () => {
	it.each(["20", "all"])(
		"forwards the session and limit=%s for restricted forums",
		async (limit) => {
			getJwtMock.mockResolvedValue("session-jwt");
			getAuthMock.mockResolvedValue({ data: [] });
			const { GET } = await import("@/app/api/v1/[...path]/route");
			const res = await GET(
				makeGetRequest(`https://web.example.com/api/v1/post-comments?postId=abc&limit=${limit}`),
				commentsCtx,
			);
			expect(res.status).toBe(200);
			expect(getAuthMock).toHaveBeenCalledWith("/api/v1/post-comments", "session-jwt", {
				postId: "abc",
				limit,
			});
			expect(getMock).not.toHaveBeenCalled();
		},
	);

	it("returns 400 INVALID_REQUEST when postId is missing", async () => {
		const { GET } = await import("@/app/api/v1/[...path]/route");
		const res = await GET(
			makeGetRequest("https://web.example.com/api/v1/post-comments"),
			commentsCtx,
		);
		expect(res.status).toBe(400);
		const body = await res.json();
		expect(body).toEqual({
			error: { code: "INVALID_REQUEST", message: "postId is required" },
		});
		expect(getMock).not.toHaveBeenCalled();
	});

	it("calls forumApi.get with searchParams object form (no string concat)", async () => {
		getMock.mockResolvedValue({ data: [], meta: { timestamp: 0, requestId: "r1" } });
		const { GET } = await import("@/app/api/v1/[...path]/route");
		const res = await GET(
			makeGetRequest("https://web.example.com/api/v1/post-comments?postId=abc"),
			commentsCtx,
		);
		expect(res.status).toBe(200);
		expect(getMock).toHaveBeenCalledTimes(1);
		const [path, params] = getMock.mock.calls[0];
		expect(path).toBe("/api/v1/post-comments");
		expect(path).not.toContain("?");
		expect(params).toBeTypeOf("object");
		expect(params).toMatchObject({ postId: "abc" });
	});

	it("forwards additional query params like limit through searchParams", async () => {
		getMock.mockResolvedValue({ data: [], meta: { timestamp: 0, requestId: "r1" } });
		const { GET } = await import("@/app/api/v1/[...path]/route");
		await GET(
			makeGetRequest("https://web.example.com/api/v1/post-comments?postId=abc&limit=20"),
			commentsCtx,
		);
		const [path, params] = getMock.mock.calls[0];
		expect(path).toBe("/api/v1/post-comments");
		expect(params).toMatchObject({ postId: "abc", limit: "20" });
	});

	it("does not concatenate hostile postId values into the URL string", async () => {
		getMock.mockResolvedValue({ data: [], meta: { timestamp: 0, requestId: "r1" } });
		const { GET } = await import("@/app/api/v1/[...path]/route");
		await GET(
			makeGetRequest("https://web.example.com/api/v1/post-comments?postId=abc%26admin%3Dtrue"),
			commentsCtx,
		);
		const [path, params] = getMock.mock.calls[0];
		expect(path).toBe("/api/v1/post-comments");
		expect(params.postId).toBe("abc&admin=true");
	});

	it("collapses ForumApiError into wrapped { error: { code, message } } and preserves status", async () => {
		const err = new ForumApiError(404, { code: "POST_NOT_FOUND", message: "Not found" });
		err.rawBody = { error: { code: "POST_NOT_FOUND", message: "Not found" } };
		getMock.mockRejectedValue(err);
		const { GET } = await import("@/app/api/v1/[...path]/route");
		const res = await GET(
			makeGetRequest("https://web.example.com/api/v1/post-comments?postId=abc"),
			commentsCtx,
		);
		expect(res.status).toBe(404);
		const body = await res.json();
		expect(body).toEqual({ error: { code: "POST_NOT_FOUND", message: "Not found" } });
	});

	it("returns the Worker success body verbatim on 2xx", async () => {
		const ok = {
			data: [{ id: "c1", body: "hi" }],
			meta: { timestamp: 1, requestId: "r2", nextCursor: null },
		};
		getMock.mockResolvedValue(ok);
		const { GET } = await import("@/app/api/v1/[...path]/route");
		const res = await GET(
			makeGetRequest("https://web.example.com/api/v1/post-comments?postId=abc"),
			commentsCtx,
		);
		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body).toEqual(ok);
	});
});
