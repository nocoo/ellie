import { describe, expect, it, vi } from "vitest";

/** first/all expose the same rows, as native D1 does under observation. */
const mockReadRows = (rows: Record<string, unknown>[]) => ({
	first: vi.fn(async () => rows[0] ?? null),
	all: vi.fn(async () => ({ success: true, results: rows, meta: {} })),
});

/**
 * Route-level integration tests that call worker.fetch() directly,
 * proving the router dispatches to the correct handlers.
 *
 * NOTE: These tests require the full monorepo environment to run because
 * they import the worker module which depends on @ellie/types.
 * Run from repo root: `bun run test:worker`.
 */

// Skip via explicit env gate. Default-on at the monorepo root; isolated
// worktrees lacking workspace deps opt out with `ELLIE_INTEGRATION=0`.
// See docs/18-quality-baseline.md §3.3.
const canRunIntegration =
	process.env.ELLIE_INTEGRATION === undefined || process.env.ELLIE_INTEGRATION === "1";

describe.skipIf(!canRunIntegration)("worker router integration", () => {
	// Dynamic import to avoid parse-time errors in isolated environments
	const getWorker = async () => (await import("../../../src/index")).default;

	type CFRequest = Request;
	interface Env {
		API_KEY: string;
		ADMIN_API_KEY: string;
		DB: D1Database;
		ENVIRONMENT: string;
		JWT_SECRET: string;
		KV: KVNamespace;
	}

	const TEST_API_KEY = "test-api-key";
	const TEST_ADMIN_API_KEY = "test-admin-api-key";

	/** Minimal mock env — handlers will hit mock DB */
	const makeEnv = (dbOverrides?: Partial<{ prepare: unknown }>): Env => ({
		API_KEY: TEST_API_KEY,
		ADMIN_API_KEY: TEST_ADMIN_API_KEY,
		DB: {
			prepare: vi.fn(() => ({
				all: vi.fn(() => Promise.resolve({ success: true, results: [] })),
				bind: vi.fn(() => ({
					first: vi.fn(() => Promise.resolve(null)),
					all: vi.fn(() => Promise.resolve({ success: true, results: [] })),
					run: vi.fn(() => Promise.resolve({ success: true, results: [], meta: {} })),
				})),
				first: vi.fn(() => Promise.resolve(null)),
			})),
			...dbOverrides,
		} as unknown as D1Database,
		ENVIRONMENT: "test",
		JWT_SECRET: "test-secret",
		KV: {
			get: vi.fn(() => Promise.resolve(null)),
			put: vi.fn(() => Promise.resolve()),
		} as unknown as KVNamespace,
	});

	/** Create a mock ExecutionContext */
	const makeCtx = (): ExecutionContext => ({
		waitUntil: vi.fn(() => {}),
		passThroughOnException: vi.fn(() => {}),
	});

	const makeRequest = (url: string, init?: RequestInit): CFRequest =>
		new Request(url, init) as CFRequest;

	/** Shorthand: inject X-API-Key header (Key A) into init */
	const withApiKey = (init?: RequestInit): RequestInit => ({
		...init,
		headers: {
			...(init?.headers ?? {}),
			"X-API-Key": TEST_API_KEY,
		},
	});

	/** Shorthand: inject X-API-Key header (Key B) for admin routes */
	const _withAdminKey = (init?: RequestInit): RequestInit => ({
		...init,
		headers: {
			...(init?.headers ?? {}),
			"X-API-Key": TEST_ADMIN_API_KEY,
		},
	});

	// ─── API Key Gate ─────────────────────────────────────

	describe("API Key validation", () => {
		it("should return 401 without X-API-Key header", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/forums"),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(401);
			const data = await response.json();
			expect(data.error.code).toBe("UNAUTHORIZED");
		});

		it("should return 401 with wrong X-API-Key", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/forums", {
					headers: { "X-API-Key": "wrong-key" },
				}),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(401);
		});

		it("should include CORS headers on 401 response", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/forums", {
					headers: { Origin: "https://ellie.nocoo.cloud" },
				}),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(401);
			expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://ellie.nocoo.cloud");
		});

		it("should NOT require API key for GET /api/live", async () => {
			const env = makeEnv({
				prepare: vi.fn(() => mockReadRows([{ probe: 1 }])),
			});

			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/live"),
				env,
				makeCtx(),
			);

			expect(response.status).toBe(200);
		});

		it("should NOT require API key for OPTIONS preflight", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/forums", {
					method: "OPTIONS",
					headers: { Origin: "https://ellie.nocoo.cloud" },
				}),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(204);
		});

		it("should pass with valid X-API-Key", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/forums", withApiKey()),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(200);
		});
	});

	// ─── CORS Preflight ───────────────────────────────────

	describe("CORS preflight", () => {
		it("should respond 204 to OPTIONS with origin", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/forums", {
					method: "OPTIONS",
					headers: {
						Origin: "https://ellie.nocoo.cloud",
					},
				}),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(204);
			expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://ellie.nocoo.cloud");
			expect(response.headers.get("Access-Control-Allow-Methods")).toBe(
				"GET, POST, PATCH, DELETE, OPTIONS",
			);
			expect(response.headers.get("Access-Control-Allow-Headers")).toContain("X-API-Key");
		});

		it("should not set Allow-Origin for disallowed origin", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/forums", {
					method: "OPTIONS",
					headers: { Origin: "https://evil.com" },
				}),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(204);
			expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
		});
	});

	// ─── Health Check ─────────────────────────────────────

	describe("GET /api/live", () => {
		it("should return health check response", async () => {
			const env = makeEnv({
				prepare: vi.fn(() => mockReadRows([{ probe: 1 }])),
			});

			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/live"),
				env,
				makeCtx(),
			);

			expect(response.status).toBe(200);
			const data = await response.json();
			expect(data.status).toBe("ok");
		});

		it("should include Access-Control-Allow-Origin for allowed origin", async () => {
			const env = makeEnv({
				prepare: vi.fn(() => mockReadRows([{ probe: 1 }])),
			});

			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/live", {
					headers: { Origin: "https://ellie.nocoo.cloud" },
				}),
				env,
				makeCtx(),
			);

			expect(response.status).toBe(200);
			expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://ellie.nocoo.cloud");
		});
	});

	// ─── Forum Routes ─────────────────────────────────────

	describe("GET /api/v1/forums", () => {
		it("should route to forum list handler", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/forums", withApiKey()),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(200);
			const data = await response.json();
			expect(data.data).toBeInstanceOf(Array);
		});
	});

	describe("GET /api/v1/forums/:id", () => {
		it("should route to forum getById handler", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/forums/1", withApiKey()),
				makeEnv(),
				makeCtx(),
			);

			// 404 because mock returns null
			expect(response.status).toBe(404);
			const data = await response.json();
			expect(data.error.code).toBe("FORUM_NOT_FOUND");
		});
	});

	// ─── Thread Routes ────────────────────────────────────

	describe("GET /api/v1/threads", () => {
		it("should route to thread list handler (requires forumId)", async () => {
			// Need to mock forum lookup for checkForumPermission
			const env = makeEnv({
				prepare: vi.fn((sql: string) => {
					// Forum visibility check query
					if (sql.includes("SELECT") && sql.includes("forums") && sql.includes("WHERE id")) {
						return {
							bind: vi.fn(() => mockReadRows([{ id: 1, status: 1, invisible: 0, password: null }])),
						};
					}
					if (sql.includes("COUNT(*) as total")) {
						return { bind: vi.fn(() => mockReadRows([{ total: 0 }])) };
					}
					// Default: return empty results
					return {
						all: vi.fn(() => Promise.resolve({ success: true, results: [] })),
						bind: vi.fn(() => ({
							first: vi.fn(() => Promise.resolve(null)),
							all: vi.fn(() => Promise.resolve({ success: true, results: [] })),
							run: vi.fn(() => Promise.resolve({ success: true, results: [], meta: {} })),
						})),
						first: vi.fn(() => Promise.resolve(null)),
					};
				}),
			});

			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/threads?forumId=1", withApiKey()),
				env,
				makeCtx(),
			);

			expect(response.status).toBe(200);
			const data = await response.json();
			expect(data.data).toBeInstanceOf(Array);
		});

		it("should return 400 without forumId", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/threads", withApiKey()),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(400);
		});
	});

	describe("GET /api/v1/threads/:id", () => {
		it("should route to thread getById handler", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/threads/1", withApiKey()),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(404);
			const data = await response.json();
			expect(data.error.code).toBe("THREAD_NOT_FOUND");
		});
	});

	// ─── Post Routes ──────────────────────────────────────

	describe("GET /api/v1/posts", () => {
		it("should route to post list handler (requires threadId)", async () => {
			// Need to mock thread and forum lookups for visibility checks
			const env = makeEnv({
				prepare: vi.fn((sql: string) => {
					// Thread→Forum JOIN visibility check (consolidated query)
					if (sql.includes("JOIN forums f")) {
						return {
							bind: vi.fn(() =>
								mockReadRows([{ forum_id: 1, sticky: 0, status: 1, visibility: "public" }]),
							),
						};
					}
					// Default: return empty results for posts
					return {
						all: vi.fn(() => Promise.resolve({ success: true, results: [] })),
						bind: vi.fn(() => ({
							first: vi.fn(() => Promise.resolve(null)),
							all: vi.fn(() => Promise.resolve({ success: true, results: [] })),
						})),
					};
				}),
			});
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/posts?threadId=1", withApiKey()),
				env,
				makeCtx(),
			);

			expect(response.status).toBe(200);
			const data = await response.json();
			expect(data.data).toBeInstanceOf(Array);
		});
	});

	describe("GET /api/v1/posts/:id", () => {
		it("should route to post getById handler", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/posts/1", withApiKey()),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(404);
			const data = await response.json();
			expect(data.error.code).toBe("POST_NOT_FOUND");
		});
	});

	// ─── User Routes ──────────────────────────────────────

	describe("GET /api/v1/users/:id", () => {
		it("should route to user getById handler", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/users/1", withApiKey()),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(404);
			const data = await response.json();
			expect(data.error.code).toBe("USER_NOT_FOUND");
		});
	});

	// ─── Auth Routes ──────────────────────────────────────

	describe("POST /api/v1/auth/login", () => {
		it("should route to auth login handler", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest(
					"https://api.example.com/api/v1/auth/login",
					withApiKey({
						method: "POST",
						headers: {
							"Content-Type": "application/json",
							"CF-Connecting-IP": "127.0.0.1",
						},
						body: JSON.stringify({
							username: "test",
							password: "test",
						}),
					}),
				),
				makeEnv(),
				makeCtx(),
			);

			// Should reach the handler (401 because user not found in mock DB)
			expect(response.status).toBe(401);
			const data = await response.json();
			expect(data.error.code).toBe("INVALID_CREDENTIALS");
		});

		it("should NOT match GET /api/v1/auth/login", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/auth/login", withApiKey()),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(404);
		});
	});

	// ─── Admin Routes ────────────────────────────────────
	// Admin routes use Key B (ADMIN_API_KEY) — Key A is rejected at the apiKey gate.
	// Admin endpoints only require Key B (no JWT needed).

	describe("Admin Forum routes", () => {
		it("GET /api/admin/forums should reject Key A (401)", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/admin/forums", withApiKey()),
				makeEnv(),
				makeCtx(),
			);
			expect(response.status).toBe(401);
		});
	});

	// ─── 404 Fallback ─────────────────────────────────────

	describe("unknown routes", () => {
		it("should return 404 with CORS headers for unknown paths", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest(
					"https://api.example.com/api/v1/unknown",
					withApiKey({
						headers: {
							Origin: "https://ellie.nocoo.cloud",
						},
					}),
				),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(404);
			expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://ellie.nocoo.cloud");
		});

		it("should return 404 for wrong HTTP method", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/forums", withApiKey({ method: "DELETE" })),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(404);
		});
	});

	// ─── Error Handling ───────────────────────────────────

	describe("500 error handling", () => {
		it("should return 500 with CORS headers when handler throws", async () => {
			const throwAsync = async () => {
				throw new Error("DB exploded");
			};
			const env = makeEnv({
				prepare: vi.fn(() => ({
					all: vi.fn(throwAsync),
					bind: vi.fn(() => ({
						first: vi.fn(throwAsync),
						all: vi.fn(throwAsync),
					})),
				})),
			});

			const response = await (await getWorker()).fetch(
				makeRequest(
					"https://api.example.com/api/v1/forums",
					withApiKey({
						headers: {
							Origin: "http://localhost:3000",
						},
					}),
				),
				env,
				makeCtx(),
			);

			expect(response.status).toBe(500);
			const data = await response.json();
			expect(data.error.code).toBe("INTERNAL_ERROR");
			expect(data.error.message).toBe("Internal server error");
			expect(data.error.details.message).toBe("DB exploded");
			expect(response.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:3000");
		});
	});

	// ─── Uncovered Route Dispatches ──────────────────────

	describe("Auth routes (refresh, logout, me)", () => {
		it("POST /api/v1/auth/refresh should reach handler", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest(
					"https://api.example.com/api/v1/auth/refresh",
					withApiKey({
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({}),
					}),
				),
				makeEnv(),
				makeCtx(),
			);

			// Handler will reject due to missing/invalid refresh token
			expect([400, 401]).toContain(response.status);
		});

		it("DELETE /api/v1/auth/logout should reach handler", async () => {
			const env = makeEnv();
			// Add KV.delete for logout handler
			(env.KV as unknown as Record<string, unknown>).delete = vi.fn(() => Promise.resolve());

			const response = await (await getWorker()).fetch(
				makeRequest(
					"https://api.example.com/api/v1/auth/logout",
					withApiKey({
						method: "DELETE",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ refreshToken: "some-token" }),
					}),
				),
				env,
				makeCtx(),
			);

			// Handler succeeds (KV.delete is fire-and-forget)
			expect(response.status).toBe(200);
		});

		it("GET /api/v1/auth/me should require auth (401)", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/auth/me", withApiKey()),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(401);
		});
	});

	describe("Authenticated write routes", () => {
		it("POST /api/v1/threads should require auth (401)", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/threads", withApiKey({ method: "POST" })),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(401);
		});

		it("POST /api/v1/posts should require auth (401)", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/posts", withApiKey({ method: "POST" })),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(401);
		});
	});

	describe("User self-service routes", () => {
		it("PATCH /api/v1/users/me should require auth (401)", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/users/me", withApiKey({ method: "PATCH" })),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(401);
		});

		it("POST /api/v1/users/me/password should require auth (401)", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest(
					"https://api.example.com/api/v1/users/me/password",
					withApiKey({ method: "POST" }),
				),
				makeEnv(),
				makeCtx(),
			);

			expect(response.status).toBe(401);
		});
	});

	describe("Attachment routes", () => {
		it("GET /api/v1/posts/:id/locate should route to handler", async () => {
			const env = makeEnv({
				prepare: vi.fn((sql: string) => {
					if (sql.includes("FROM posts WHERE id = ?")) {
						return {
							bind: vi.fn(() =>
								mockReadRows([{ id: 42, thread_id: 7, position: 25, invisible: 0 }]),
							),
						};
					}
					if (sql.includes("FROM threads t") && sql.includes("JOIN forums f")) {
						return {
							bind: vi.fn(() =>
								mockReadRows([
									{
										id: 7,
										forum_id: 1,
										sticky: 0,
										status: 1,
										visibility: "public",
										author_id: 1,
										anonymous_author: 0,
										last_poster_id: 1,
										anonymous_last_poster: 0,
										moderator_ids: "",
									},
								]),
							),
						};
					}
					if (sql.includes("FROM settings")) {
						return {
							all: vi.fn(() => Promise.resolve({ success: true, results: [] })),
							bind: vi.fn(() => mockReadRows([])),
						};
					}
					return { bind: vi.fn(() => mockReadRows([])) };
				}),
			});
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/posts/42/locate", withApiKey()),
				env,
				makeCtx(),
			);
			expect(response.status).toBe(200);
			const body = (await response.json()) as {
				data: { postId: number; threadId: number; position: number; page: number };
			};
			expect(body.data).toEqual({ postId: 42, threadId: 7, position: 25, page: 2 });
		});

		it("GET /api/v1/posts/:id/attachments should route to handler", async () => {
			// Need to mock post, thread, and forum lookups for visibility checks
			const env = makeEnv({
				prepare: vi.fn((sql: string) => {
					// Post lookup query - get thread_id
					if (sql.includes("SELECT") && sql.includes("posts") && sql.includes("WHERE id")) {
						return {
							bind: vi.fn(() => mockReadRows([{ thread_id: 1, invisible: 0 }])),
						};
					}
					// Thread lookup query with JOIN forums
					if (sql.includes("FROM threads t") && sql.includes("JOIN forums f")) {
						return {
							bind: vi.fn(() =>
								mockReadRows([
									{
										id: 1,
										forum_id: 1,
										sticky: 0,
										status: 1,
										visibility: "public",
										author_id: 99,
										moderator_ids: "",
									},
								]),
							),
						};
					}
					// Attachment list query
					if (sql.includes("SELECT * FROM attachments")) {
						return {
							bind: vi.fn(() => ({
								all: vi.fn(() => Promise.resolve({ success: true, results: [], meta: {} })),
							})),
						};
					}
					// Default
					return {
						all: vi.fn(() => Promise.resolve({ success: true, results: [] })),
						bind: vi.fn(() => ({
							first: vi.fn(() => Promise.resolve(null)),
							all: vi.fn(() => Promise.resolve({ success: true, results: [] })),
						})),
					};
				}),
			});
			const response = await (await getWorker()).fetch(
				makeRequest("https://api.example.com/api/v1/posts/1/attachments", withApiKey()),
				env,
				makeCtx(),
			);

			expect(response.status).toBe(200);
			const data = await response.json();
			expect(data.data).toBeInstanceOf(Array);
		});
	});

	// ─── Moderation Routes ───────────────────────────────
	// Moderation routes use Key A + JWT + role ∈ {1,2,3}

	describe("Moderation routes", () => {
		it("PATCH /api/v1/moderation/threads/:id/sticky should require auth (401)", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest(
					"https://api.example.com/api/v1/moderation/threads/1/sticky",
					withApiKey({ method: "PATCH" }),
				),
				makeEnv(),
				makeCtx(),
			);
			expect(response.status).toBe(401);
		});

		it("PATCH /api/v1/moderation/threads/:id/digest should require auth (401)", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest(
					"https://api.example.com/api/v1/moderation/threads/1/digest",
					withApiKey({ method: "PATCH" }),
				),
				makeEnv(),
				makeCtx(),
			);
			expect(response.status).toBe(401);
		});

		it("PATCH /api/v1/moderation/threads/:id/close should require auth (401)", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest(
					"https://api.example.com/api/v1/moderation/threads/1/close",
					withApiKey({ method: "PATCH" }),
				),
				makeEnv(),
				makeCtx(),
			);
			expect(response.status).toBe(401);
		});

		it("PATCH /api/v1/moderation/threads/:id/move should require auth (401)", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest(
					"https://api.example.com/api/v1/moderation/threads/1/move",
					withApiKey({ method: "PATCH" }),
				),
				makeEnv(),
				makeCtx(),
			);
			expect(response.status).toBe(401);
		});

		it("DELETE /api/v1/moderation/posts/:id should require auth (401)", async () => {
			const response = await (await getWorker()).fetch(
				makeRequest(
					"https://api.example.com/api/v1/moderation/posts/1",
					withApiKey({ method: "DELETE" }),
				),
				makeEnv(),
				makeCtx(),
			);
			expect(response.status).toBe(401);
		});
	});
});
