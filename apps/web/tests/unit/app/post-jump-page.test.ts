import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ForumApiError } from "@/lib/forum-api";

const redirectMock = vi.fn((url: string) => {
	throw new Error(`NEXT_REDIRECT:${url}`);
});
const notFoundMock = vi.fn(() => {
	throw new Error("NEXT_NOT_FOUND");
});
const getMock = vi.fn();
const getAuthMock = vi.fn();
const getWorkerJwtMock = vi.fn();

vi.mock("next/navigation", () => ({
	redirect: (url: string) => redirectMock(url),
	notFound: () => notFoundMock(),
}));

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

beforeEach(() => {
	redirectMock.mockClear();
	notFoundMock.mockClear();
	getMock.mockReset();
	getAuthMock.mockReset();
	getWorkerJwtMock.mockReset();
});

afterEach(() => {
	vi.resetModules();
});

describe("PostJumpPage (/posts/[id])", () => {
	it("redirects page 1 post to bare /threads/:tid#post-:pid", async () => {
		getWorkerJwtMock.mockResolvedValueOnce(null);
		getMock.mockResolvedValueOnce({
			data: { postId: 8509886, threadId: 671274, position: 1, page: 1 },
		});
		const { default: PostJumpPage } = await import("@/app/(forum)/posts/[id]/page");
		await expect(
			PostJumpPage({
				params: Promise.resolve({ id: "8509886" }),
				searchParams: Promise.resolve({ tid: "671274" }),
			}),
		).rejects.toThrow("NEXT_REDIRECT:/threads/671274#post-8509886");
	});

	it("redirects paged post to /threads/:tid/:page#post-:pid with viewer JWT", async () => {
		getWorkerJwtMock.mockResolvedValueOnce("viewer-jwt");
		getAuthMock.mockResolvedValueOnce({
			data: { postId: 8729611, threadId: 671274, position: 322, page: 17 },
		});
		const { default: PostJumpPage } = await import("@/app/(forum)/posts/[id]/page");
		await expect(
			PostJumpPage({
				params: Promise.resolve({ id: "8729611" }),
				searchParams: Promise.resolve({}),
			}),
		).rejects.toThrow("NEXT_REDIRECT:/threads/671274/17#post-8729611");
		expect(getAuthMock).toHaveBeenCalledWith("/api/v1/posts/8729611/locate", "viewer-jwt");
	});

	it("falls back to /threads/:tid when post is deleted (404) or forbidden (403) and tid is valid", async () => {
		getWorkerJwtMock.mockResolvedValueOnce(null);
		getMock.mockRejectedValueOnce(new ForumApiError(404, "POST_NOT_FOUND", "Not found"));
		const { default: PostJumpPage } = await import("@/app/(forum)/posts/[id]/page");
		await expect(
			PostJumpPage({
				params: Promise.resolve({ id: "999" }),
				searchParams: Promise.resolve({ tid: "671274" }),
			}),
		).rejects.toThrow("NEXT_REDIRECT:/threads/671274");

		getWorkerJwtMock.mockResolvedValueOnce(null);
		getMock.mockRejectedValueOnce(new ForumApiError(403, "FORBIDDEN", "Forbidden"));
		await expect(
			PostJumpPage({
				params: Promise.resolve({ id: "999" }),
				searchParams: Promise.resolve({ tid: "671274" }),
			}),
		).rejects.toThrow("NEXT_REDIRECT:/threads/671274");
	});

	it("returns notFound when post is missing and no valid fallback tid is provided", async () => {
		getWorkerJwtMock.mockResolvedValueOnce(null);
		getMock.mockRejectedValueOnce(new ForumApiError(404, "POST_NOT_FOUND", "Not found"));
		const { default: PostJumpPage } = await import("@/app/(forum)/posts/[id]/page");
		await expect(
			PostJumpPage({
				params: Promise.resolve({ id: "999" }),
				searchParams: Promise.resolve({ tid: "9999999999999" }),
			}),
		).rejects.toThrow("NEXT_NOT_FOUND");
	});

	it("rejects invalid post id without calling Worker", async () => {
		const { default: PostJumpPage } = await import("@/app/(forum)/posts/[id]/page");
		await expect(
			PostJumpPage({
				params: Promise.resolve({ id: "01" }),
				searchParams: Promise.resolve({ tid: "671274" }),
			}),
		).rejects.toThrow("NEXT_REDIRECT:/threads/671274");
		expect(getMock).not.toHaveBeenCalled();
		expect(getAuthMock).not.toHaveBeenCalled();

		await expect(
			PostJumpPage({
				params: Promise.resolve({ id: "../evil" }),
				searchParams: Promise.resolve({}),
			}),
		).rejects.toThrow("NEXT_NOT_FOUND");
		expect(getMock).not.toHaveBeenCalled();
	});
});
