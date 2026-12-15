import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CFRequest, Env } from "../../src/lib/env";

const mockHandler = vi.hoisted(() => () => vi.fn(async () => new Response("ok", { status: 200 })));

vi.mock("../../src/handlers/live", () => ({
	live: mockHandler(),
}));
vi.mock("../../src/handlers/forum", () => ({
	list: mockHandler(),
	summaries: mockHandler(),
	summaryGates: mockHandler(),
	getById: mockHandler(),
	getAncestors: mockHandler(),
	getThreadTypes: mockHandler(),
	setAnnouncement: mockHandler(),
}));
vi.mock("../../src/handlers/thread", () => ({
	list: mockHandler(),
	count: mockHandler(),
	getById: mockHandler(),
	create: mockHandler(),
}));
vi.mock("../../src/handlers/thread-edit", () => ({
	editThreadSubject: mockHandler(),
}));
vi.mock("../../src/handlers/post", () => ({
	list: mockHandler(),
	getById: mockHandler(),
	locate: mockHandler(),
	create: mockHandler(),
}));
vi.mock("../../src/handlers/stats", () => ({
	stats: mockHandler(),
}));
vi.mock("../../src/handlers/home", () => ({
	homeContext: mockHandler(),
}));
vi.mock("../../src/handlers/forum-list", () => ({
	forumListContext: mockHandler(),
}));
vi.mock("../../src/handlers/thread-context", () => ({
	threadContext: mockHandler(),
}));
vi.mock("../../src/handlers/cap", () => ({
	challenge: mockHandler(),
	redeem: mockHandler(),
}));
vi.mock("../../src/handlers/auth", () => ({
	login: mockHandler(),
	refresh: mockHandler(),
	logout: mockHandler(),
	me: mockHandler(),
	register: mockHandler(),
	checkUsername: mockHandler(),
}));
vi.mock("../../src/handlers/me", () => ({
	updateProfile: mockHandler(),
	changePassword: mockHandler(),
}));
vi.mock("../../src/handlers/message", () => ({
	list: mockHandler(),
	unreadCount: mockHandler(),
	markAllRead: mockHandler(),
	getById: mockHandler(),
	create: mockHandler(),
	remove: mockHandler(),
}));
vi.mock("../../src/handlers/post-comment", () => ({
	list: mockHandler(),
	create: mockHandler(),
	batchByPostIds: mockHandler(),
}));
vi.mock("../../src/handlers/report", () => ({
	create: mockHandler(),
	checkPermission: mockHandler(),
}));
vi.mock("../../src/handlers/moderation", () => ({
	setSticky: mockHandler(),
	setDigest: mockHandler(),
	setClose: mockHandler(),
	moveThread: mockHandler(),
	setHighlight: mockHandler(),
	deleteThread: mockHandler(),
	deletePost: mockHandler(),
	editPost: mockHandler(),
	getUserStatus: mockHandler(),
	getUserIpRecords: mockHandler(),
	muteUser: mockHandler(),
	unmuteUser: mockHandler(),
	banUser: mockHandler(),
	unbanUser: mockHandler(),
	nukeUser: mockHandler(),
}));
vi.mock("../../src/handlers/recommended", () => ({
	addRecommend: mockHandler(),
	removeRecommend: mockHandler(),
	listRecommendedThreads: mockHandler(),
}));
vi.mock("../../src/handlers/user-content", () => ({
	deleteMyPost: mockHandler(),
	deleteMyThread: mockHandler(),
	editMyPost: mockHandler(),
}));
vi.mock("../../src/handlers/user", () => ({
	getById: mockHandler(),
	getAvatarPath: mockHandler(),
	listThreads: mockHandler(),
	listPosts: mockHandler(),
	listDigest: mockHandler(),
	search: mockHandler(),
	batchGet: mockHandler(),
}));
vi.mock("../../src/handlers/search", () => ({
	searchThreads: mockHandler(),
}));
vi.mock("../../src/handlers/digest", () => ({
	list: mockHandler(),
	stats: mockHandler(),
	filters: mockHandler(),
}));
vi.mock("../../src/handlers/settings", () => ({
	list: mockHandler(),
}));
vi.mock("../../src/handlers/attachment", () => ({
	listByPost: mockHandler(),
	batchByPostIds: mockHandler(),
}));
vi.mock("../../src/handlers/admin/forum", () => ({
	list: mockHandler(),
	create: mockHandler(),
	getById: mockHandler(),
	update: mockHandler(),
	remove: mockHandler(),
	reorder: mockHandler(),
	merge: mockHandler(),
}));
vi.mock("../../src/handlers/admin/thread", () => ({
	list: mockHandler(),
	getById: mockHandler(),
	update: mockHandler(),
	remove: mockHandler(),
	batchDelete: mockHandler(),
	batchMove: mockHandler(),
}));
vi.mock("../../src/handlers/admin/post", () => ({
	list: mockHandler(),
	getById: mockHandler(),
	update: mockHandler(),
	remove: mockHandler(),
	batchDelete: mockHandler(),
}));
vi.mock("../../src/handlers/admin/user", () => ({
	list: mockHandler(),
	getById: mockHandler(),
	update: mockHandler(),
	ban: mockHandler(),
	unban: mockHandler(),
	nuke: mockHandler(),
	purge: mockHandler(),
	batchFetch: mockHandler(),
	batchStatus: mockHandler(),
	batchRole: mockHandler(),
	batchRecalcCounters: mockHandler(),
	listStaff: mockHandler(),
	recalcCounters: mockHandler(),
}));
vi.mock("../../src/handlers/admin/statistics", () => ({
	recalcForums: mockHandler(),
	recalcThreads: mockHandler(),
	recalcUsers: mockHandler(),
	recalcPostForumIds: mockHandler(),
	getStatsJob: mockHandler(),
}));
vi.mock("../../src/handlers/admin/attachment", () => ({
	list: mockHandler(),
	getById: mockHandler(),
	remove: mockHandler(),
	batchDelete: mockHandler(),
}));
vi.mock("../../src/handlers/admin/ipBan", () => ({
	list: mockHandler(),
	create: mockHandler(),
	getById: mockHandler(),
	update: mockHandler(),
	remove: mockHandler(),
	batchDelete: mockHandler(),
	checkIp: mockHandler(),
}));
vi.mock("../../src/handlers/admin/censorWord", () => ({
	list: mockHandler(),
	create: mockHandler(),
	getById: mockHandler(),
	update: mockHandler(),
	remove: mockHandler(),
	batchDelete: mockHandler(),
	test: mockHandler(),
}));
vi.mock("../../src/handlers/admin/stats", () => ({
	handleStats: mockHandler(),
}));
vi.mock("../../src/handlers/admin/settings", () => ({
	list: mockHandler(),
	bulkUpdate: mockHandler(),
}));
vi.mock("../../src/handlers/admin/report", () => ({
	list: mockHandler(),
	getById: mockHandler(),
	update: mockHandler(),
	batchDelete: mockHandler(),
}));
vi.mock("../../src/handlers/admin/adminLog", () => ({
	list: mockHandler(),
	getById: mockHandler(),
}));
vi.mock("../../src/handlers/admin/announcement", () => ({
	list: mockHandler(),
	create: mockHandler(),
	getById: mockHandler(),
	update: mockHandler(),
	remove: mockHandler(),
	batchDelete: mockHandler(),
}));
vi.mock("../../src/lib/daily-statistics", () => ({
	refreshDailyStatistics: vi.fn(async () => {}),
}));
vi.mock("../../src/lib/analytics/loginHistory", () => ({
	cleanupLoginHistory: vi.fn(async () => 0),
	scheduleLoginHistory: vi.fn(),
}));
vi.mock("../../src/lib/cap", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../src/lib/cap")>();
	return { ...actual, cleanupCapState: vi.fn(async () => 0) };
});
vi.mock("../../src/lib/refresh-token", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../src/lib/refresh-token")>();
	return { ...actual, cleanupRefreshTokens: vi.fn(async () => 0) };
});
vi.mock("../../src/lib/email-verify", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../src/lib/email-verify")>();
	return { ...actual, cleanupEmailVerificationState: vi.fn(async () => 0) };
});
vi.mock("../../src/lib/upload-objects", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../src/lib/upload-objects")>();
	return {
		...actual,
		cleanupOrphanUploads: vi.fn(async () => ({ deletedCount: 0, failedCount: 0 })),
	};
});
vi.mock("../../src/handlers/internal/statisticsBatch", () => ({
	statisticsBatchHandler: mockHandler(),
}));

const checkMaintenanceMock = vi.fn(async () => null);
vi.mock("../../src/middleware/maintenance", () => ({
	checkMaintenance: (...args: unknown[]) => checkMaintenanceMock(...args),
}));

const authMiddlewareMock = vi.fn(async () => new Response(null, { status: 401 }));
const authMiddlewareVerifiedMock = vi.fn(async () => new Response(null, { status: 401 }));
const requireVerifiedEmailMock = vi.fn(async () => new Response(null, { status: 401 }));
vi.mock("../../src/middleware/auth", () => ({
	authMiddleware: (...args: unknown[]) => authMiddlewareMock(...args),
	authMiddlewareVerified: (...args: unknown[]) => authMiddlewareVerifiedMock(...args),
	requireVerifiedEmail: (...args: unknown[]) => requireVerifiedEmailMock(...args),
	optionalAuthVerified: vi.fn(async () => null),
}));

const handleUploadMock = vi.fn(async () => new Response("{}", { status: 200 }));
vi.mock("../../src/lib/upload", () => ({
	handleUpload: (...args: unknown[]) => handleUploadMock(...args),
}));

const handleGetPostImageMock = vi.fn(async () => new Response("img", { status: 200 }));
vi.mock("../../src/lib/postImage", () => ({
	handleGetPostImage: (...args: unknown[]) => handleGetPostImageMock(...args),
}));

import worker from "../../src/index";

const MODULE_PATHS: Record<string, string> = {
	forum: "../../src/handlers/forum",
	thread: "../../src/handlers/thread",
	"thread-edit": "../../src/handlers/thread-edit",
	post: "../../src/handlers/post",
	attachment: "../../src/handlers/attachment",
	user: "../../src/handlers/user",
	search: "../../src/handlers/search",
	digest: "../../src/handlers/digest",
	stats: "../../src/handlers/stats",
	home: "../../src/handlers/home",
	"forum-list": "../../src/handlers/forum-list",
	"thread-context": "../../src/handlers/thread-context",
	settings: "../../src/handlers/settings",
	auth: "../../src/handlers/auth",
	cap: "../../src/handlers/cap",
	me: "../../src/handlers/me",
	message: "../../src/handlers/message",
	"post-comment": "../../src/handlers/post-comment",
	report: "../../src/handlers/report",
	moderation: "../../src/handlers/moderation",
	recommended: "../../src/handlers/recommended",
	"user-content": "../../src/handlers/user-content",
	"admin/forum": "../../src/handlers/admin/forum",
	"admin/thread": "../../src/handlers/admin/thread",
	"admin/post": "../../src/handlers/admin/post",
	"admin/user": "../../src/handlers/admin/user",
	"admin/statistics": "../../src/handlers/admin/statistics",
	"admin/attachment": "../../src/handlers/admin/attachment",
	"admin/ipBan": "../../src/handlers/admin/ipBan",
	"admin/censorWord": "../../src/handlers/admin/censorWord",
	"admin/stats": "../../src/handlers/admin/stats",
	"admin/settings": "../../src/handlers/admin/settings",
	"admin/report": "../../src/handlers/admin/report",
	"admin/adminLog": "../../src/handlers/admin/adminLog",
	"admin/announcement": "../../src/handlers/admin/announcement",
};

async function expectHandlerCalled(mod: string, fn: string): Promise<void> {
	const modulePath = MODULE_PATHS[mod];
	const m = await import(modulePath);
	expect(m[fn]).toHaveBeenCalledTimes(1);
}

const TEST_API_KEY = "test-api-key";
const TEST_ADMIN_API_KEY = "test-admin-key";

function makeEnv(overrides?: Partial<Env>): Env {
	return {
		API_KEY: TEST_API_KEY,
		ADMIN_API_KEY: TEST_ADMIN_API_KEY,
		DB: {} as D1Database,
		ENVIRONMENT: "test",
		JWT_SECRET: "test-secret",
		KV: {} as KVNamespace,
		...overrides,
	} as Env;
}

function makeCtx(): ExecutionContext {
	return {
		waitUntil: vi.fn(),
		passThroughOnException: vi.fn(),
	} as unknown as ExecutionContext;
}

function makeRequest(method: string, path: string, headers?: Record<string, string>): CFRequest {
	return new Request(`https://api.example.com${path}`, {
		method,
		headers: {
			"X-API-Key": TEST_API_KEY,
			...(headers ?? {}),
		},
	}) as CFRequest;
}

describe("router (src/index.ts)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		checkMaintenanceMock.mockResolvedValue(null);
		authMiddlewareMock.mockResolvedValue(new Response(null, { status: 401 }));
	});

	describe("CORS preflight", () => {
		it("should return 204 with CORS headers for OPTIONS", async () => {
			const env = makeEnv();
			const ctx = makeCtx();
			const request = new Request("https://api.example.com/api/v1/forums", {
				method: "OPTIONS",
				headers: { Origin: "https://ellie.nocoo.cloud" },
			}) as CFRequest;

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(204);
			expect(response.headers.get("Access-Control-Allow-Methods")).toBe(
				"GET, POST, PATCH, DELETE, OPTIONS",
			);
		});

		it("should skip API key validation for OPTIONS", async () => {
			const env = makeEnv();
			const ctx = makeCtx();
			const request = new Request("https://api.example.com/api/v1/forums", {
				method: "OPTIONS",
			}) as CFRequest;

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(204);
		});
	});

	describe("API key gate", () => {
		it("should reject requests without API key and include CORS headers", async () => {
			const env = makeEnv();
			const ctx = makeCtx();
			const request = new Request("https://api.example.com/api/v1/forums", {
				method: "GET",
				headers: { Origin: "https://ellie.nocoo.cloud" },
			}) as CFRequest;

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(401);
			expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://ellie.nocoo.cloud");
		});

		it("should reject requests with wrong API key", async () => {
			const env = makeEnv();
			const ctx = makeCtx();
			const request = new Request("https://api.example.com/api/v1/forums", {
				method: "GET",
				headers: { "X-API-Key": "wrong-key" },
			}) as CFRequest;

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(401);
		});

		it("should pass through with correct API key", async () => {
			const env = makeEnv();
			const ctx = makeCtx();
			const request = makeRequest("GET", "/api/v1/forums");

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(200);
		});
	});

	describe("maintenance gate", () => {
		it("should block when maintenance is active", async () => {
			checkMaintenanceMock.mockResolvedValue(
				new Response(JSON.stringify({ error: { code: "MAINTENANCE" } }), { status: 503 }),
			);
			const env = makeEnv();
			const ctx = makeCtx();
			const request = makeRequest("GET", "/api/v1/forums");

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(503);
		});

		it("should pass through when maintenance is disabled", async () => {
			checkMaintenanceMock.mockResolvedValue(null);
			const env = makeEnv();
			const ctx = makeCtx();
			const request = makeRequest("GET", "/api/v1/forums");

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(200);
		});
	});

	describe("health check", () => {
		it("should respond without API key for /api/live", async () => {
			const env = makeEnv();
			const ctx = makeCtx();
			const request = new Request("https://api.example.com/api/live", {
				method: "GET",
			}) as CFRequest;

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(200);
		});
	});

	describe("upload route", () => {
		it("should return 401 when auth fails for upload", async () => {
			requireVerifiedEmailMock.mockResolvedValue(new Response(null, { status: 401 }));
			const env = makeEnv();
			const ctx = makeCtx();
			const request = makeRequest("POST", "/api/v1/upload");

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(401);
			expect(handleUploadMock).not.toHaveBeenCalled();
		});

		it("should delegate to handleUpload when auth succeeds", async () => {
			requireVerifiedEmailMock.mockResolvedValue({ user: { userId: 42, role: 0 } });
			handleUploadMock.mockResolvedValue(new Response("{}", { status: 200 }));
			const env = makeEnv();
			const ctx = makeCtx();
			const request = makeRequest("POST", "/api/v1/upload");

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(200);
			expect(handleUploadMock).toHaveBeenCalledWith(request, env, ctx, 42, undefined);
		});

		it("should propagate §5.4 EMAIL_NOT_VERIFIED payload from requireVerifiedEmail", async () => {
			const { EMAIL_NOT_VERIFIED_PAYLOAD } = await import("@ellie/types");
			requireVerifiedEmailMock.mockResolvedValue(
				new Response(JSON.stringify(EMAIL_NOT_VERIFIED_PAYLOAD), {
					status: 403,
					headers: { "Content-Type": "application/json" },
				}),
			);
			const env = makeEnv();
			const ctx = makeCtx();
			const request = makeRequest("POST", "/api/v1/upload");

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(403);
			expect(handleUploadMock).not.toHaveBeenCalled();
			const body = await response.json();
			expect(body).toEqual(EMAIL_NOT_VERIFIED_PAYLOAD);
		});
	});

	describe("post-image GET route", () => {
		it("should return 401 without X-API-Key", async () => {
			const env = makeEnv();
			const ctx = makeCtx();
			const request = new Request(
				"https://api.example.com/api/v1/post-images/550e8400-e29b-41d4-a716-446655440000.jpg",
				{ method: "GET" },
			) as CFRequest;

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(401);
			expect(handleGetPostImageMock).not.toHaveBeenCalled();
		});

		it("should return 401 with wrong X-API-Key", async () => {
			const env = makeEnv();
			const ctx = makeCtx();
			const request = new Request(
				"https://api.example.com/api/v1/post-images/550e8400-e29b-41d4-a716-446655440000.jpg",
				{ method: "GET", headers: { "X-API-Key": "wrong-key" } },
			) as CFRequest;

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(401);
			expect(handleGetPostImageMock).not.toHaveBeenCalled();
		});

		it("should delegate to handleGetPostImage with path suffix when Key A presented", async () => {
			handleGetPostImageMock.mockResolvedValue(
				new Response("img", {
					status: 200,
					headers: { "Content-Type": "image/jpeg" },
				}),
			);
			const env = makeEnv();
			const ctx = makeCtx();
			const request = makeRequest(
				"GET",
				"/api/v1/post-images/550e8400-e29b-41d4-a716-446655440000.jpg",
			);

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(200);
			expect(handleGetPostImageMock).toHaveBeenCalledTimes(1);
			expect(handleGetPostImageMock.mock.calls[0][0]).toBe(
				"550e8400-e29b-41d4-a716-446655440000.jpg",
			);
			expect(handleGetPostImageMock.mock.calls[0][1]).toMatchObject({
				API_KEY: env.API_KEY,
				ENVIRONMENT: env.ENVIRONMENT,
				JWT_SECRET: env.JWT_SECRET,
				KV: env.KV,
			});
			expect(handleGetPostImageMock.mock.calls[0][1].DB).toBeDefined();
		});

		it("should not match POST on /api/v1/post-images/...", async () => {
			const env = makeEnv();
			const ctx = makeCtx();
			const request = makeRequest(
				"POST",
				"/api/v1/post-images/550e8400-e29b-41d4-a716-446655440000.jpg",
			);

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(404);
			expect(handleGetPostImageMock).not.toHaveBeenCalled();
		});
	});

	describe("404 fallback", () => {
		it("should return 404 for unknown paths", async () => {
			const env = makeEnv();
			const ctx = makeCtx();
			const request = makeRequest("GET", "/api/v1/nonexistent-route");

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(404);
			const data = await response.json();
			expect(data.error.code).toBe("NOT_FOUND");
		});

		it("should return 404 for wrong HTTP method on existing path", async () => {
			const env = makeEnv();
			const ctx = makeCtx();
			const request = makeRequest("DELETE", "/api/v1/forums");

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(404);
		});

		it("should return 401 (not 404) for non-prefixed path with valid Key A", async () => {
			const env = makeEnv();
			const ctx = makeCtx();
			const request = makeRequest("GET", "/foo/bar");

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(401);
			const data = await response.json();
			expect(data.error.code).toBe("UNAUTHORIZED");
		});

		it("should return 401 for /api (no version segment) with valid Key A", async () => {
			const env = makeEnv();
			const ctx = makeCtx();
			const request = makeRequest("GET", "/api");

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(401);
		});
	});

	describe("error handler", () => {
		it("should return 500 when handler throws", async () => {
			const { list } = await import("../../src/handlers/forum");
			(list as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("DB connection failed"));

			const env = makeEnv();
			const ctx = makeCtx();
			const request = makeRequest("GET", "/api/v1/forums");

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(500);
			const data = await response.json();
			expect(data.error.code).toBe("INTERNAL_ERROR");
			expect(data.error.details.message).toBe("DB connection failed");
		});

		it("should handle non-Error thrown values", async () => {
			const { list } = await import("../../src/handlers/forum");
			(list as ReturnType<typeof vi.fn>).mockRejectedValueOnce("string error");

			const env = makeEnv();
			const ctx = makeCtx();
			const request = makeRequest("GET", "/api/v1/forums");

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).toBe(500);
			const data = await response.json();
			expect(data.error.details.message).toBe("string error");
		});
	});

	describe("scheduled", () => {
		it("dispatches the daily cron to statistics and retention independently", async () => {
			const loginHistory = await import("../../src/lib/analytics/loginHistory");
			const statsRollover = await import("../../src/lib/daily-statistics");
			const cap = await import("../../src/lib/cap");
			const refreshToken = await import("../../src/lib/refresh-token");
			const emailVerify = await import("../../src/lib/email-verify");
			const uploadObjects = await import("../../src/lib/upload-objects");
			(loginHistory.cleanupLoginHistory as ReturnType<typeof vi.fn>).mockClear();
			(statsRollover.refreshDailyStatistics as ReturnType<typeof vi.fn>).mockClear();
			(cap.cleanupCapState as ReturnType<typeof vi.fn>).mockClear();
			(refreshToken.cleanupRefreshTokens as ReturnType<typeof vi.fn>).mockClear();
			(emailVerify.cleanupEmailVerificationState as ReturnType<typeof vi.fn>).mockClear();
			(uploadObjects.cleanupOrphanUploads as ReturnType<typeof vi.fn>).mockClear();
			const env = makeEnv();
			const ctx = makeCtx();
			const event = { cron: "0 19 * * *" } as ScheduledEvent;

			await worker.scheduled(event, env, ctx);

			expect(ctx.waitUntil).toHaveBeenCalledTimes(6);
			expect(statsRollover.refreshDailyStatistics).toHaveBeenCalledTimes(1);
			expect(loginHistory.cleanupLoginHistory).toHaveBeenCalledTimes(1);
			expect(cap.cleanupCapState).toHaveBeenCalledTimes(1);
			expect(refreshToken.cleanupRefreshTokens).toHaveBeenCalledTimes(1);
			expect(emailVerify.cleanupEmailVerificationState).toHaveBeenCalledTimes(1);
			expect(uploadObjects.cleanupOrphanUploads).toHaveBeenCalledTimes(1);
		});

		it("dispatches the 03:00 Asia/Shanghai cron to cleanupLoginHistory", async () => {
			const loginHistory = await import("../../src/lib/analytics/loginHistory");
			(loginHistory.cleanupLoginHistory as ReturnType<typeof vi.fn>).mockClear();
			const env = makeEnv();
			const ctx = makeCtx();
			const event = { cron: "0 19 * * *" } as ScheduledEvent;

			await worker.scheduled(event, env, ctx);

			expect(ctx.waitUntil).toHaveBeenCalledTimes(6);
			expect(loginHistory.cleanupLoginHistory).toHaveBeenCalledTimes(1);
		});

		it("swallows cleanupLoginHistory rejection so cron does not bubble", async () => {
			const loginHistory = await import("../../src/lib/analytics/loginHistory");
			const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
			(loginHistory.cleanupLoginHistory as ReturnType<typeof vi.fn>).mockImplementationOnce(
				async () => {
					throw new Error("D1 outage");
				},
			);
			const tasks: Promise<unknown>[] = [];
			const ctx = {
				waitUntil: vi.fn((p: Promise<unknown>) => {
					tasks.push(p);
				}),
				passThroughOnException: vi.fn(),
			} as unknown as ExecutionContext;
			const env = makeEnv();
			const event = { cron: "0 19 * * *" } as ScheduledEvent;

			await worker.scheduled(event, env, ctx);
			await Promise.all(tasks);

			expect(warn).toHaveBeenCalledWith("[cron] cleanupLoginHistory failed", expect.any(Error));
			warn.mockRestore();
		});

		it("logs a warning on an unknown cron schedule (drift safety net)", async () => {
			const loginHistory = await import("../../src/lib/analytics/loginHistory");
			(loginHistory.cleanupLoginHistory as ReturnType<typeof vi.fn>).mockClear();
			const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
			const env = makeEnv();
			const ctx = makeCtx();
			const event = { cron: "1 2 3 4 5" } as ScheduledEvent;

			await worker.scheduled(event, env, ctx);

			expect(ctx.waitUntil).not.toHaveBeenCalled();
			expect(loginHistory.cleanupLoginHistory).not.toHaveBeenCalled();
			expect(warn).toHaveBeenCalledWith(
				"[cron] unknown schedule fired",
				expect.objectContaining({ cron: "1 2 3 4 5" }),
			);
			warn.mockRestore();
		});
	});

	describe("retired today-visits ingest", () => {
		it("does not bypass the API key gate", async () => {
			const response = await worker.fetch(
				new Request("https://api.example.com/api/internal/analytics/ingest", {
					method: "POST",
				}) as CFRequest,
				makeEnv(),
				makeCtx(),
			);
			expect(response.status).toBe(401);
		});
	});

	describe("statistics batch route order", () => {
		it.each(["GET", "PUT", "DELETE", "OPTIONS"])(
			"dispatches %s to the dedicated method guard before generic auth or preflight",
			async (method) => {
				const batch = await import("../../src/handlers/internal/statisticsBatch");
				const actual = await vi.importActual<typeof batch>(
					"../../src/handlers/internal/statisticsBatch",
				);
				vi.mocked(batch.statisticsBatchHandler).mockImplementationOnce(
					actual.statisticsBatchHandler,
				);
				const request = new Request("https://api.example.com/api/internal/statistics/batch", {
					method,
				}) as CFRequest;
				const response = await worker.fetch(request, makeEnv(), makeCtx());
				expect(response.status).toBe(405);
				expect(await response.json()).toEqual({
					error: { code: "METHOD_NOT_ALLOWED", message: "POST required" },
				});
				expect(checkMaintenanceMock).not.toHaveBeenCalled();
			},
		);
		it("dispatches POST /api/internal/statistics/batch before the API key gate", async () => {
			const env = makeEnv();
			const ctx = makeCtx();
			const request = new Request("https://api.example.com/api/internal/statistics/batch", {
				method: "POST",
			}) as CFRequest;

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).not.toBe(401);
			const batch = await import("../../src/handlers/internal/statisticsBatch");
			expect(batch.statisticsBatchHandler).toHaveBeenCalledTimes(1);
		});
	});

	describe("admin key B gate", () => {
		it("should reject admin routes with wrong admin key", async () => {
			const env = makeEnv();
			const ctx = makeCtx();
			const request = new Request("https://api.example.com/api/admin/forums", {
				method: "GET",
				headers: {
					"X-API-Key": TEST_API_KEY,
				},
			}) as CFRequest;

			const response = await worker.fetch(request, env, ctx);

			expect(response.status).not.toBe(200);
		});
	});

	describe("route dispatch", () => {
		function makeAdminRequest(method: string, path: string): CFRequest {
			return new Request(`https://api.example.com${path}`, {
				method,
				headers: { "X-API-Key": TEST_ADMIN_API_KEY },
			}) as CFRequest;
		}

		describe("public routes", () => {
			it.each([
				["GET", "/api/v1/forums", "forum", "list"],
				["GET", "/api/v1/forums/summaries", "forum", "summaries"],
				["GET", "/api/v1/forums/summary-gates", "forum", "summaryGates"],
				["GET", "/api/v1/forums/1", "forum", "getById"],
				["GET", "/api/v1/forums/1/ancestors", "forum", "getAncestors"],
				["GET", "/api/v1/forums/1/thread-types", "forum", "getThreadTypes"],
				["GET", "/api/v1/forums/1/recommended-threads", "recommended", "listRecommendedThreads"],
				["GET", "/api/v1/threads", "thread", "list"],
				["GET", "/api/v1/threads/count", "thread", "count"],
				["GET", "/api/v1/threads/1", "thread", "getById"],
				["GET", "/api/v1/posts", "post", "list"],
				["GET", "/api/v1/posts/1", "post", "getById"],
				["GET", "/api/v1/posts/1/attachments", "attachment", "listByPost"],
				["GET", "/api/v1/users/1", "user", "getById"],
				["GET", "/api/v1/users/1/threads", "user", "listThreads"],
				["GET", "/api/v1/users/1/posts", "user", "listPosts"],
				["GET", "/api/v1/users/1/digest", "user", "listDigest"],
				["GET", "/api/v1/users/search", "user", "search"],
				["GET", "/api/v1/search/threads", "search", "searchThreads"],
				["GET", "/api/v1/digest", "digest", "list"],
				["GET", "/api/v1/digest/stats", "digest", "stats"],
				["GET", "/api/v1/digest/filters", "digest", "filters"],
				["GET", "/api/v1/stats", "stats", "stats"],
				["POST", "/api/v1/forums/context", "forum-list", "forumListContext"],
				["POST", "/api/v1/home/context", "home", "homeContext"],
				["POST", "/api/v1/threads/context", "thread-context", "threadContext"],
				["GET", "/api/v1/settings", "settings", "list"],
			])("%s %s → %s.%s", async (method, path, mod, fn) => {
				const request = makeRequest(method, path);
				const response = await worker.fetch(request, makeEnv(), makeCtx());
				expect(response.status).toBe(200);
				await expectHandlerCalled(mod, fn);
			});
		});

		describe("auth routes", () => {
			it.each([
				["POST", "/api/v1/auth/login", "auth", "login"],
				["POST", "/api/v1/auth/refresh", "auth", "refresh"],
				["DELETE", "/api/v1/auth/logout", "auth", "logout"],
				["GET", "/api/v1/auth/me", "auth", "me"],
				["POST", "/api/v1/auth/register", "auth", "register"],
				["GET", "/api/v1/auth/check-username", "auth", "checkUsername"],
				["POST", "/api/v1/cap/challenge", "cap", "challenge"],
				["POST", "/api/v1/cap/redeem", "cap", "redeem"],
			])("%s %s → %s.%s", async (method, path, mod, fn) => {
				const request = makeRequest(method, path);
				const response = await worker.fetch(request, makeEnv(), makeCtx());
				expect(response.status).toBe(200);
				await expectHandlerCalled(mod, fn);
			});
		});

		describe("authenticated routes", () => {
			it.each([
				["POST", "/api/v1/threads", "thread", "create"],
				["POST", "/api/v1/posts", "post", "create"],
				["PATCH", "/api/v1/forums/1/announcement", "forum", "setAnnouncement"],
				["PATCH", "/api/v1/users/me", "me", "updateProfile"],
				["POST", "/api/v1/users/me/password", "me", "changePassword"],
				["GET", "/api/v1/messages", "message", "list"],
				["GET", "/api/v1/messages/unread-count", "message", "unreadCount"],
				["POST", "/api/v1/messages/mark-all-read", "message", "markAllRead"],
				["GET", "/api/v1/messages/1", "message", "getById"],
				["POST", "/api/v1/messages", "message", "create"],
				["DELETE", "/api/v1/messages/1", "message", "remove"],
				["GET", "/api/v1/post-comments", "post-comment", "list"],
				["POST", "/api/v1/post-comments", "post-comment", "create"],
				["POST", "/api/v1/post-comments/batch", "post-comment", "batchByPostIds"],
				["POST", "/api/v1/reports", "report", "create"],
				["GET", "/api/v1/posting-permission", "report", "checkPermission"],
				["DELETE", "/api/v1/me/posts/1", "user-content", "deleteMyPost"],
				["DELETE", "/api/v1/me/threads/1", "user-content", "deleteMyThread"],
				["PATCH", "/api/v1/me/posts/1", "user-content", "editMyPost"],
				["PATCH", "/api/v1/threads/1", "thread-edit", "editThreadSubject"],
			])("%s %s → %s.%s", async (method, path, mod, fn) => {
				const request = makeRequest(method, path);
				const response = await worker.fetch(request, makeEnv(), makeCtx());
				expect(response.status).toBe(200);
				await expectHandlerCalled(mod, fn);
			});
		});

		describe("moderation routes", () => {
			it.each([
				["PATCH", "/api/v1/moderation/threads/1/sticky", "moderation", "setSticky"],
				["PATCH", "/api/v1/moderation/threads/1/digest", "moderation", "setDigest"],
				["PATCH", "/api/v1/moderation/threads/1/close", "moderation", "setClose"],
				["PATCH", "/api/v1/moderation/threads/1/move", "moderation", "moveThread"],
				["PATCH", "/api/v1/moderation/threads/1/highlight", "moderation", "setHighlight"],
				["POST", "/api/v1/moderation/threads/1/recommend", "recommended", "addRecommend"],
				["DELETE", "/api/v1/moderation/threads/1/recommend", "recommended", "removeRecommend"],
				["DELETE", "/api/v1/moderation/threads/1", "moderation", "deleteThread"],
				["DELETE", "/api/v1/moderation/posts/1", "moderation", "deletePost"],
				["PATCH", "/api/v1/moderation/posts/1", "moderation", "editPost"],
				["GET", "/api/v1/moderation/users/1/status", "moderation", "getUserStatus"],
				["GET", "/api/v1/moderation/users/1/ip-records", "moderation", "getUserIpRecords"],
				["POST", "/api/v1/moderation/users/1/mute", "moderation", "muteUser"],
				["POST", "/api/v1/moderation/users/1/unmute", "moderation", "unmuteUser"],
				["POST", "/api/v1/moderation/users/1/ban", "moderation", "banUser"],
				["POST", "/api/v1/moderation/users/1/unban", "moderation", "unbanUser"],
				["POST", "/api/v1/moderation/users/1/nuke", "moderation", "nukeUser"],
			])("%s %s → %s.%s", async (method, path, mod, fn) => {
				const request = makeRequest(method, path);
				const response = await worker.fetch(request, makeEnv(), makeCtx());
				expect(response.status).toBe(200);
				await expectHandlerCalled(mod, fn);
			});
		});

		describe("recommend route order (DELETE /recommend must not fall into deleteThread)", () => {
			it("POST /recommend → recommended.addRecommend, NOT moderation.deleteThread", async () => {
				const request = makeRequest("POST", "/api/v1/moderation/threads/123/recommend");
				const response = await worker.fetch(request, makeEnv(), makeCtx());
				expect(response.status).toBe(200);
				const recommended = await import("../../src/handlers/recommended");
				const moderation = await import("../../src/handlers/moderation");
				expect(recommended.addRecommend).toHaveBeenCalledTimes(1);
				expect(moderation.deleteThread).not.toHaveBeenCalled();
			});

			it("DELETE /recommend → recommended.removeRecommend, NOT moderation.deleteThread", async () => {
				const request = makeRequest("DELETE", "/api/v1/moderation/threads/123/recommend");
				const response = await worker.fetch(request, makeEnv(), makeCtx());
				expect(response.status).toBe(200);
				const recommended = await import("../../src/handlers/recommended");
				const moderation = await import("../../src/handlers/moderation");
				expect(recommended.removeRecommend).toHaveBeenCalledTimes(1);
				expect(moderation.deleteThread).not.toHaveBeenCalled();
			});

			it("bare DELETE /threads/:id (no /recommend suffix) still routes to deleteThread", async () => {
				const request = makeRequest("DELETE", "/api/v1/moderation/threads/123");
				const response = await worker.fetch(request, makeEnv(), makeCtx());
				expect(response.status).toBe(200);
				const recommended = await import("../../src/handlers/recommended");
				const moderation = await import("../../src/handlers/moderation");
				expect(moderation.deleteThread).toHaveBeenCalledTimes(1);
				expect(recommended.removeRecommend).not.toHaveBeenCalled();
			});

			it("GET /api/v1/forums/:id/recommended-threads → recommended.listRecommendedThreads, NOT forum.getById", async () => {
				const request = makeRequest("GET", "/api/v1/forums/1/recommended-threads");
				const response = await worker.fetch(request, makeEnv(), makeCtx());
				expect(response.status).toBe(200);
				const recommended = await import("../../src/handlers/recommended");
				const forum = await import("../../src/handlers/forum");
				expect(recommended.listRecommendedThreads).toHaveBeenCalledTimes(1);
				expect(forum.getById).not.toHaveBeenCalled();
			});
		});

		describe("admin routes", () => {
			it.each([
				["GET", "/api/admin/forums", "admin/forum", "list"],
				["POST", "/api/admin/forums", "admin/forum", "create"],
				["GET", "/api/admin/forums/1", "admin/forum", "getById"],
				["PATCH", "/api/admin/forums/1", "admin/forum", "update"],
				["DELETE", "/api/admin/forums/1", "admin/forum", "remove"],
				["POST", "/api/admin/forums/reorder", "admin/forum", "reorder"],
				["POST", "/api/admin/forums/1/merge", "admin/forum", "merge"],
				["GET", "/api/admin/threads", "admin/thread", "list"],
				["GET", "/api/admin/threads/1", "admin/thread", "getById"],
				["PATCH", "/api/admin/threads/1", "admin/thread", "update"],
				["DELETE", "/api/admin/threads/1", "admin/thread", "remove"],
				["POST", "/api/admin/threads/batch-delete", "admin/thread", "batchDelete"],
				["POST", "/api/admin/threads/batch-move", "admin/thread", "batchMove"],
				["GET", "/api/admin/posts", "admin/post", "list"],
				["GET", "/api/admin/posts/1", "admin/post", "getById"],
				["PATCH", "/api/admin/posts/1", "admin/post", "update"],
				["DELETE", "/api/admin/posts/1", "admin/post", "remove"],
				["POST", "/api/admin/posts/batch-delete", "admin/post", "batchDelete"],
				["GET", "/api/admin/users", "admin/user", "list"],
				["GET", "/api/admin/users/1", "admin/user", "getById"],
				["PATCH", "/api/admin/users/1", "admin/user", "update"],
				["POST", "/api/admin/users/1/ban", "admin/user", "ban"],
				["POST", "/api/admin/users/1/nuke", "admin/user", "nuke"],
				["POST", "/api/admin/users/1/recalc-counters", "admin/user", "recalcCounters"],
				["GET", "/api/admin/users/batch", "admin/user", "batchFetch"],
				["POST", "/api/admin/users/batch-status", "admin/user", "batchStatus"],
				["POST", "/api/admin/users/batch-role", "admin/user", "batchRole"],
				["POST", "/api/admin/users/batch-recalc-counters", "admin/user", "batchRecalcCounters"],
				["GET", "/api/admin/users/staff", "admin/user", "listStaff"],
				["POST", "/api/admin/statistics/recalc-forums", "admin/statistics", "recalcForums"],
				["POST", "/api/admin/statistics/recalc-threads", "admin/statistics", "recalcThreads"],
				["POST", "/api/admin/statistics/recalc-users", "admin/statistics", "recalcUsers"],
				["GET", "/api/admin/attachments", "admin/attachment", "list"],
				["GET", "/api/admin/attachments/1", "admin/attachment", "getById"],
				["DELETE", "/api/admin/attachments/1", "admin/attachment", "remove"],
				["POST", "/api/admin/attachments/batch-delete", "admin/attachment", "batchDelete"],
				["GET", "/api/admin/ip-bans", "admin/ipBan", "list"],
				["POST", "/api/admin/ip-bans", "admin/ipBan", "create"],
				["GET", "/api/admin/ip-bans/1", "admin/ipBan", "getById"],
				["PATCH", "/api/admin/ip-bans/1", "admin/ipBan", "update"],
				["DELETE", "/api/admin/ip-bans/1", "admin/ipBan", "remove"],
				["POST", "/api/admin/ip-bans/batch-delete", "admin/ipBan", "batchDelete"],
				["GET", "/api/admin/ip-bans/check-ip", "admin/ipBan", "checkIp"],
				["GET", "/api/admin/censor-words", "admin/censorWord", "list"],
				["POST", "/api/admin/censor-words", "admin/censorWord", "create"],
				["GET", "/api/admin/censor-words/1", "admin/censorWord", "getById"],
				["PATCH", "/api/admin/censor-words/1", "admin/censorWord", "update"],
				["DELETE", "/api/admin/censor-words/1", "admin/censorWord", "remove"],
				["POST", "/api/admin/censor-words/batch-delete", "admin/censorWord", "batchDelete"],
				["POST", "/api/admin/censor-words/test", "admin/censorWord", "test"],
				["GET", "/api/admin/stats", "admin/stats", "handleStats"],
				["GET", "/api/admin/settings", "admin/settings", "list"],
				["PUT", "/api/admin/settings", "admin/settings", "bulkUpdate"],
				["GET", "/api/admin/reports", "admin/report", "list"],
				["GET", "/api/admin/reports/1", "admin/report", "getById"],
				["PATCH", "/api/admin/reports/1", "admin/report", "update"],
				["POST", "/api/admin/reports/batch-delete", "admin/report", "batchDelete"],
				["GET", "/api/admin/admin-logs", "admin/adminLog", "list"],
				["GET", "/api/admin/admin-logs/1", "admin/adminLog", "getById"],
				["GET", "/api/admin/announcements", "admin/announcement", "list"],
				["POST", "/api/admin/announcements", "admin/announcement", "create"],
				["GET", "/api/admin/announcements/1", "admin/announcement", "getById"],
				["PATCH", "/api/admin/announcements/1", "admin/announcement", "update"],
				["DELETE", "/api/admin/announcements/1", "admin/announcement", "remove"],
				["POST", "/api/admin/announcements/batch-delete", "admin/announcement", "batchDelete"],
			])("%s %s → %s.%s", async (method, path, mod, fn) => {
				const request = makeAdminRequest(method, path);
				const response = await worker.fetch(request, makeEnv(), makeCtx());
				expect(response.status).toBe(200);
				await expectHandlerCalled(mod, fn);
			});
		});
	});
});
