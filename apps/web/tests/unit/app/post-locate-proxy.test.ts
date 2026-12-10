import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ForumApiError } from "@/lib/forum-api";

const getMock = vi.fn();
const getAuthMock = vi.fn();
const getWorkerJwtMock = vi.fn();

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

vi.mock("@/lib/forum-auth", () => ({
	getWorkerJwt: () => getWorkerJwtMock(),
}));

vi.mock("@/lib/client-ip", () => ({
	extractClientIp: () => "",
}));

beforeEach(() => {
	getMock.mockReset();
	getAuthMock.mockReset();
	getWorkerJwtMock.mockReset();
	process.env.AUTH_URL = "https://web.example.com";
	process.env.WORKER_API_URL = "https://worker.example.com";
	process.env.FORUM_API_KEY = "test-key";
});

afterEach(() => {
	vi.resetModules();
});

describe("GET /api/v1/posts/[id]/locate proxy route", () => {
	it("forwards valid anonymous locate request to Worker", async () => {
		getWorkerJwtMock.mockResolvedValueOnce(null);
		getMock.mockResolvedValueOnce({
			data: { postId: 8729611, threadId: 671274, position: 322, page: 17 },
		});
		const { GET } = await import("@/app/api/v1/[...path]/route");
		const res = await GET(new Request("https://web.example.com/api/v1/posts/8729611/locate"), {
			params: Promise.resolve({ path: ["posts", "8729611", "locate"] }),
		});
		expect(res.status).toBe(200);
		expect(getMock).toHaveBeenCalledWith("/api/v1/posts/8729611/locate");
		expect(await res.json()).toEqual({
			data: { postId: 8729611, threadId: 671274, position: 322, page: 17 },
		});
	});

	it("forwards authenticated JWT when viewer is signed in", async () => {
		getWorkerJwtMock.mockResolvedValueOnce("jwt-token-123");
		getAuthMock.mockResolvedValueOnce({
			data: { postId: 50, threadId: 671274, position: 25, page: 2 },
		});
		const { GET } = await import("@/app/api/v1/[...path]/route");
		const res = await GET(new Request("https://web.example.com/api/v1/posts/50/locate"), {
			params: Promise.resolve({ path: ["posts", "50", "locate"] }),
		});
		expect(res.status).toBe(200);
		expect(getAuthMock).toHaveBeenCalledWith(
			"/api/v1/posts/50/locate",
			"jwt-token-123",
			undefined,
			{ ip: undefined, userAgent: undefined },
		);
	});

	it.each(["0", "-1", "01", "abc", "../admin", "9999999999999", "123?x=1"])(
		"rejects invalid id %s at the proxy boundary without calling Worker",
		async (badId) => {
			const { GET } = await import("@/app/api/v1/[...path]/route");
			const res = await GET(
				new Request(`https://web.example.com/api/v1/posts/${encodeURIComponent(badId)}/locate`),
				{ params: Promise.resolve({ path: ["posts", badId, "locate"] }) },
			);
			expect(res.status).toBe(404);
			expect(getMock).not.toHaveBeenCalled();
			expect(getAuthMock).not.toHaveBeenCalled();
		},
	);

	it("preserves Worker 403 and 404 ForumApiError responses", async () => {
		getWorkerJwtMock.mockResolvedValueOnce(null);
		getMock.mockRejectedValueOnce(new ForumApiError(403, "FORBIDDEN", "No access"));
		const { GET } = await import("@/app/api/v1/[...path]/route");
		const res403 = await GET(new Request("https://web.example.com/api/v1/posts/50/locate"), {
			params: Promise.resolve({ path: ["posts", "50", "locate"] }),
		});
		expect(res403.status).toBe(403);

		getWorkerJwtMock.mockResolvedValueOnce(null);
		getMock.mockRejectedValueOnce(new ForumApiError(404, "POST_NOT_FOUND", "Not found"));
		const res404 = await GET(new Request("https://web.example.com/api/v1/posts/99999/locate"), {
			params: Promise.resolve({ path: ["posts", "99999", "locate"] }),
		});
		expect(res404.status).toBe(404);
	});
});
