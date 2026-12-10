import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forwardForumProxy, matchForumProxyRoute } from "@/lib/forum-proxy-routes";

const getMock = vi.fn();
const getAllMock = vi.fn();
const getAuthMock = vi.fn();
const postAuthMock = vi.fn();
const patchAuthMock = vi.fn();
const deleteAuthMock = vi.fn();
const getWorkerJwtMock = vi.fn();
const clearMock = vi.fn();
const clearPrefixMock = vi.fn();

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
	authPatch: vi.fn(),
}));

vi.mock("@/lib/client-ip", () => ({
	extractClientIp: () => "",
}));

vi.mock("@/lib/memory-runtime", () => ({
	getMemoryRuntime: () => ({ clear: clearMock, clearPrefix: clearPrefixMock }),
}));

beforeEach(() => {
	vi.clearAllMocks();
	process.env.AUTH_URL = "https://web.example.com";
});

afterEach(() => {
	vi.resetModules();
});

describe("matchForumProxyRoute", () => {
	it("prioritizes static segments over :param at the same position", () => {
		const unread = matchForumProxyRoute("GET", ["messages", "unread-count"]);
		expect(unread?.spec.pattern).toBe("messages/unread-count");
		expect(unread?.params).toEqual({});

		const messageById = matchForumProxyRoute("GET", ["messages", "42"]);
		expect(messageById?.spec.pattern).toBe("messages/:id");
		expect(messageById?.params).toEqual({ id: "42" });

		const userSearch = matchForumProxyRoute("GET", ["users", "search"]);
		expect(userSearch?.spec.pattern).toBe("users/search");

		const userById = matchForumProxyRoute("GET", ["users", "42"]);
		expect(userById?.spec.pattern).toBe("users/:id");
		expect(userById?.params).toEqual({ id: "42" });

		const revoke = matchForumProxyRoute("POST", ["posts", "42", "ratings", "7", "revoke"]);
		expect(revoke?.spec.pattern).toBe("posts/:id/ratings/:ratingId/revoke");
		expect(revoke?.params).toEqual({ id: "42", ratingId: "7" });
	});

	it("blocks non-browser context/internal/SSR endpoints, wrong methods, and unsafe segments", () => {
		// Server-only context & internal routes must never be exposed via browser proxy
		expect(matchForumProxyRoute("POST", ["home", "context"])).toBeNull();
		expect(matchForumProxyRoute("POST", ["forums", "context"])).toBeNull();
		expect(matchForumProxyRoute("POST", ["threads", "context"])).toBeNull();
		expect(matchForumProxyRoute("GET", ["forums", "summaries"])).toBeNull();
		expect(matchForumProxyRoute("GET", ["forums", "summary-gates"])).toBeNull();
		expect(matchForumProxyRoute("GET", ["threads"])).toBeNull();
		expect(matchForumProxyRoute("GET", ["threads", "count"])).toBeNull();
		expect(matchForumProxyRoute("GET", ["posts"])).toBeNull();
		expect(matchForumProxyRoute("POST", ["auth", "login"])).toBeNull();
		expect(matchForumProxyRoute("POST", ["auth", "register"])).toBeNull();
		// Static routes handled by dedicated route.ts files are not in catch-all allowlist
		expect(matchForumProxyRoute("GET", ["settings"])).toBeNull();
		expect(matchForumProxyRoute("POST", ["upload"])).toBeNull();
		expect(matchForumProxyRoute("POST", ["cap", "challenge"])).toBeNull();
		// Wrong HTTP methods & unsafe segments
		expect(matchForumProxyRoute("DELETE", ["forums"])).toBeNull();
		expect(matchForumProxyRoute("GET", [])).toBeNull();
		expect(matchForumProxyRoute("GET", ["users", "..", "internal"])).toBeNull();
		expect(matchForumProxyRoute("GET", ["users", "."])).toBeNull();
		expect(matchForumProxyRoute("GET", ["users", "a/b"])).toBeNull();
		expect(matchForumProxyRoute("GET", ["users", "a\\b"])).toBeNull();
		expect(matchForumProxyRoute("GET", ["users", "a%2Fb"])).toBeNull();
		expect(matchForumProxyRoute("GET", ["users", "a%5Cb"])).toBeNull();
		expect(matchForumProxyRoute("GET", ["users", ""])).toBeNull();
	});
});

describe("forwardForumProxy", () => {
	it("returns 404 no-store when route is not in allowlist", async () => {
		const req = new Request("https://web.example.com/api/v1/home/context", { method: "POST" });
		const res = await forwardForumProxy(req, ["home", "context"]);
		expect(res.status).toBe(404);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		expect(await res.json()).toEqual({ error: { code: "NOT_FOUND", message: "Not found" } });
	});

	it("validates and normalizes GET /api/v1/users/:id", async () => {
		const badRes = await forwardForumProxy(
			new Request("https://web.example.com/api/v1/users/abc"),
			["users", "abc"],
		);
		expect(badRes.status).toBe(400);
		expect(await badRes.json()).toEqual({
			error: { code: "INVALID_ID", message: "Invalid user ID" },
		});
		expect(getMock).not.toHaveBeenCalled();

		getWorkerJwtMock.mockResolvedValueOnce(null);
		getMock.mockResolvedValueOnce({ data: { id: 7 } });
		const okRes = await forwardForumProxy(new Request("https://web.example.com/api/v1/users/007"), [
			"users",
			"007",
		]);
		expect(okRes.status).toBe(200);
		expect(getMock).toHaveBeenCalledWith("/api/v1/users/7");
	});

	it("projects body on POST /api/v1/users/me/email/correct", async () => {
		getWorkerJwtMock.mockResolvedValueOnce("jwt-1");
		postAuthMock.mockResolvedValueOnce({ data: { ok: true } });
		const req = new Request("https://web.example.com/api/v1/users/me/email/correct", {
			method: "POST",
			headers: { Origin: "https://web.example.com", "Content-Type": "application/json" },
			body: JSON.stringify({ email: "a@b.com", extra: "dropped" }),
		});
		const res = await forwardForumProxy(req, ["users", "me", "email", "correct"]);
		expect(res.status).toBe(200);
		expect(postAuthMock).toHaveBeenCalledWith(
			"/api/v1/users/me/email/correct",
			{ email: "a@b.com" },
			"jwt-1",
			{ ip: undefined, userAgent: undefined },
		);
	});

	it("runs homeDisplay invalidation on announcement edits and user moderation writes", async () => {
		getWorkerJwtMock.mockResolvedValueOnce("jwt-1");
		patchAuthMock.mockResolvedValueOnce({ data: { ok: true } });
		const req = new Request("https://web.example.com/api/v1/forums/3/announcement", {
			method: "PATCH",
			headers: { Origin: "https://web.example.com", "Content-Type": "application/json" },
			body: JSON.stringify({ announcement: "hi" }),
		});
		const res = await forwardForumProxy(req, ["forums", "3", "announcement"]);
		expect(res.status).toBe(200);
		expect(clearMock).toHaveBeenCalledWith("home-display");
	});

	it("clears forum-read and thread-detail on thread recommend writes (including non-numeric fallback)", async () => {
		getWorkerJwtMock.mockResolvedValue("jwt-1");
		postAuthMock.mockResolvedValueOnce({ data: { ok: true } });
		const postReq = new Request("https://web.example.com/api/v1/moderation/threads/9/recommend", {
			method: "POST",
			headers: { Origin: "https://web.example.com" },
		});
		expect(
			(await forwardForumProxy(postReq, ["moderation", "threads", "9", "recommend"])).status,
		).toBe(200);
		expect(clearMock).toHaveBeenCalledWith("forum-read");
		expect(clearMock).toHaveBeenCalledWith("home-display");
		expect(clearMock).toHaveBeenCalledWith("thread-detail", "thread:9");

		clearMock.mockClear();
		deleteAuthMock.mockResolvedValueOnce({ data: { ok: true } });
		const delReq = new Request("https://web.example.com/api/v1/moderation/threads/bad/recommend", {
			method: "DELETE",
			headers: { Origin: "https://web.example.com" },
		});
		expect(
			(await forwardForumProxy(delReq, ["moderation", "threads", "bad", "recommend"])).status,
		).toBe(200);
		expect(clearMock).toHaveBeenCalledWith("forum-read");
		expect(clearMock).toHaveBeenCalledWith("thread-detail");
	});
});
