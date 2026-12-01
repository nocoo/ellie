import { UserRole } from "@ellie/types";
import { describe, expect, it, vi } from "vitest";
import * as postHandler from "../../../src/handlers/post";
import type { Env } from "../../../src/lib/env";
import { createJwtForRole, createMockKV, TEST_JWT_SECRET } from "../../helpers";

const THREAD_AUTHOR_ID = 100;
const FORUM_MOD_ID = 200;
const OTHER_USER_ID = 300;

interface MockLocateDbOpts {
	postRow: { id: number; thread_id: number; position: number; invisible: number } | null;
	visRow: Record<string, unknown> | null;
	postsPerPage?: string | null;
	userRole?: number;
	userStatus?: number;
}

function createMockDb(opts: MockLocateDbOpts) {
	const queries: Array<{ sql: string; bindings: unknown[] }> = [];
	const db = {
		prepare: vi.fn((sql: string) => {
			const record = (bindings: unknown[]) => {
				queries.push({ sql, bindings });
			};
			if (sql.includes("FROM threads") && sql.includes("JOIN forums")) {
				return {
					bind: vi.fn((...bindings: unknown[]) => {
						record(bindings);
						return {
							first: vi.fn(() => Promise.resolve(opts.visRow)),
						};
					}),
				};
			}
			if (sql.includes("FROM users WHERE id = ?")) {
				return {
					bind: vi.fn((...bindings: unknown[]) => {
						record(bindings);
						return {
							first: vi.fn(() =>
								Promise.resolve(
									opts.userRole !== undefined
										? { role: opts.userRole, status: opts.userStatus ?? 0, email_verified_at: 1 }
										: null,
								),
							),
						};
					}),
				};
			}
			if (sql.includes("FROM settings")) {
				const rows =
					opts.postsPerPage != null
						? [
								{
									key: "general.pagination.posts_per_page",
									value: opts.postsPerPage,
									type: "number",
								},
							]
						: [];
				return {
					all: vi.fn(() => {
						record([]);
						return Promise.resolve({ success: true, results: rows });
					}),
					bind: vi.fn((...bindings: unknown[]) => {
						record(bindings);
						return {
							first: vi.fn(() => Promise.resolve(rows[0] ?? null)),
							all: vi.fn(() => Promise.resolve({ success: true, results: rows })),
						};
					}),
				};
			}
			if (sql.includes("FROM posts WHERE id = ?")) {
				return {
					bind: vi.fn((...bindings: unknown[]) => {
						record(bindings);
						return {
							first: vi.fn(() => Promise.resolve(opts.postRow)),
						};
					}),
				};
			}
			return {
				bind: vi.fn((...bindings: unknown[]) => {
					record(bindings);
					return {
						first: vi.fn(() => Promise.resolve(null)),
						all: vi.fn(() => Promise.resolve({ success: true, results: [] })),
					};
				}),
			};
		}),
	};
	return { db: db as unknown as D1Database, queries };
}

function makeEnv(db: D1Database): Env {
	return {
		DB: db,
		KV: createMockKV(),
		R2: {} as R2Bucket,
		API_KEY: "test-api-key",
		ADMIN_API_KEY: "test-admin-key",
		JWT_SECRET: TEST_JWT_SECRET,
		ENVIRONMENT: "test",
	};
}

function makePublicVisRow(overrides: Record<string, unknown> = {}) {
	return {
		id: 671274,
		forum_id: 150,
		sticky: 0,
		author_id: THREAD_AUTHOR_ID,
		anonymous_author: 0,
		last_poster_id: THREAD_AUTHOR_ID,
		anonymous_last_poster: 0,
		status: 1,
		visibility: "public",
		moderator_ids: String(FORUM_MOD_ID),
		...overrides,
	};
}

function makeRequest(path: string, token?: string): Request {
	const headers: Record<string, string> = { "X-API-Key": "test-api-key" };
	if (token) headers.Authorization = `Bearer ${token}`;
	return new Request(`https://api.example.com${path}`, { headers });
}

describe("GET /api/v1/posts/:id/locate", () => {
	describe("pagination math & settings", () => {
		it("locates position=1 on page 1", async () => {
			const { db, queries } = createMockDb({
				postRow: { id: 8509886, thread_id: 671274, position: 1, invisible: 0 },
				visRow: makePublicVisRow(),
			});
			const res = await postHandler.locate(
				makeRequest("/api/v1/posts/8509886/locate"),
				makeEnv(db),
			);
			expect(res.status).toBe(200);
			const body = (await res.json()) as { data: Record<string, number> };
			expect(body.data).toEqual({
				postId: 8509886,
				threadId: 671274,
				position: 1,
				page: 1,
			});
			// Verify parameterized binding for post lookup
			const postQuery = queries.find((q) => q.sql.includes("FROM posts WHERE id = ?"));
			expect(postQuery?.bindings).toEqual([8509886]);
		});

		it("locates boundary positions (20 -> p1, 21 -> p2, 322 -> p17) at default 20/page", async () => {
			for (const [position, expectedPage] of [
				[20, 1],
				[21, 2],
				[322, 17],
			] as const) {
				const { db } = createMockDb({
					postRow: { id: 8729611, thread_id: 671274, position, invisible: 0 },
					visRow: makePublicVisRow(),
				});
				const res = await postHandler.locate(
					makeRequest("/api/v1/posts/8729611/locate"),
					makeEnv(db),
				);
				expect(res.status).toBe(200);
				const body = (await res.json()) as { data: { page: number } };
				expect(body.data.page).toBe(expectedPage);
			}
		});

		it("honors general.pagination.posts_per_page setting and clamps out-of-range values", async () => {
			// Custom 15/page: position 322 -> ceil(322/15) = 22
			const custom = createMockDb({
				postRow: { id: 8729611, thread_id: 671274, position: 322, invisible: 0 },
				visRow: makePublicVisRow(),
				postsPerPage: "15",
			});
			const resCustom = await postHandler.locate(
				makeRequest("/api/v1/posts/8729611/locate"),
				makeEnv(custom.db),
			);
			expect(((await resCustom.json()) as { data: { page: number } }).data.page).toBe(22);

			// Oversized 500 clamped to 100: position 322 -> ceil(322/100) = 4
			const clamped = createMockDb({
				postRow: { id: 8729611, thread_id: 671274, position: 322, invisible: 0 },
				visRow: makePublicVisRow(),
				postsPerPage: "500",
			});
			const resClamped = await postHandler.locate(
				makeRequest("/api/v1/posts/8729611/locate"),
				makeEnv(clamped.db),
			);
			expect(((await resClamped.json()) as { data: { page: number } }).data.page).toBe(4);

			// Non-positive setting falls back to default 20
			const bad = createMockDb({
				postRow: { id: 8729611, thread_id: 671274, position: 41, invisible: 0 },
				visRow: makePublicVisRow(),
				postsPerPage: "0",
			});
			const resBad = await postHandler.locate(
				makeRequest("/api/v1/posts/8729611/locate"),
				makeEnv(bad.db),
			);
			expect(((await resBad.json()) as { data: { page: number } }).data.page).toBe(3);
		});

		it("clamps non-positive post position to page 1", async () => {
			const { db } = createMockDb({
				postRow: { id: 10, thread_id: 1, position: 0, invisible: 0 },
				visRow: makePublicVisRow({ thread_id: 1 }),
			});
			const res = await postHandler.locate(makeRequest("/api/v1/posts/10/locate"), makeEnv(db));
			expect(res.status).toBe(200);
			const body = (await res.json()) as { data: { page: number } };
			expect(body.data.page).toBe(1);
		});
	});

	describe("strict parameter type & length validation", () => {
		it.each([
			"/api/v1/posts/0/locate",
			"/api/v1/posts/-5/locate",
			"/api/v1/posts/0123/locate",
			"/api/v1/posts/abc/locate",
			"/api/v1/posts/123abc/locate",
			"/api/v1/posts/9999999999999/locate",
			"/api/v1/posts/1.5/locate",
		])("rejects invalid id %s with 404 without querying DB", async (path) => {
			const { db, queries } = createMockDb({
				postRow: { id: 1, thread_id: 1, position: 1, invisible: 0 },
				visRow: makePublicVisRow(),
			});
			const res = await postHandler.locate(makeRequest(path), makeEnv(db));
			expect(res.status).toBe(404);
			expect(queries).toHaveLength(0);
		});
	});

	describe("visibility & authorization gates", () => {
		it("returns 404 when post does not exist", async () => {
			const { db } = createMockDb({ postRow: null, visRow: null });
			const res = await postHandler.locate(makeRequest("/api/v1/posts/9999/locate"), makeEnv(db));
			expect(res.status).toBe(404);
		});

		it("returns 404 when post is invisible (deleted/hidden)", async () => {
			const { db } = createMockDb({
				postRow: { id: 50, thread_id: 671274, position: 5, invisible: -1 },
				visRow: makePublicVisRow(),
			});
			const res = await postHandler.locate(makeRequest("/api/v1/posts/50/locate"), makeEnv(db));
			expect(res.status).toBe(404);
		});

		it("returns 404 for moderated thread (sticky=-2) to anonymous/other users, 200 to author/mod", async () => {
			const modVis = makePublicVisRow({ sticky: -2 });
			const anon = createMockDb({
				postRow: { id: 50, thread_id: 671274, position: 25, invisible: 0 },
				visRow: modVis,
			});
			expect(
				(await postHandler.locate(makeRequest("/api/v1/posts/50/locate"), makeEnv(anon.db))).status,
			).toBe(404);

			const otherToken = await createJwtForRole(UserRole.User, OTHER_USER_ID);
			const other = createMockDb({
				postRow: { id: 50, thread_id: 671274, position: 25, invisible: 0 },
				visRow: modVis,
				userRole: UserRole.User,
			});
			expect(
				(
					await postHandler.locate(
						makeRequest("/api/v1/posts/50/locate", otherToken),
						makeEnv(other.db),
					)
				).status,
			).toBe(404);

			const authorToken = await createJwtForRole(UserRole.User, THREAD_AUTHOR_ID);
			const author = createMockDb({
				postRow: { id: 50, thread_id: 671274, position: 25, invisible: 0 },
				visRow: modVis,
				userRole: UserRole.User,
			});
			expect(
				(
					await postHandler.locate(
						makeRequest("/api/v1/posts/50/locate", authorToken),
						makeEnv(author.db),
					)
				).status,
			).toBe(200);

			const modToken = await createJwtForRole(UserRole.Mod, FORUM_MOD_ID);
			const mod = createMockDb({
				postRow: { id: 50, thread_id: 671274, position: 25, invisible: 0 },
				visRow: modVis,
				userRole: UserRole.Mod,
			});
			expect(
				(
					await postHandler.locate(
						makeRequest("/api/v1/posts/50/locate", modToken),
						makeEnv(mod.db),
					)
				).status,
			).toBe(200);
		});

		it("returns 404 when forum is inactive", async () => {
			const { db } = createMockDb({
				postRow: { id: 50, thread_id: 671274, position: 5, invisible: 0 },
				visRow: makePublicVisRow({ status: 0 }),
			});
			const res = await postHandler.locate(makeRequest("/api/v1/posts/50/locate"), makeEnv(db));
			expect(res.status).toBe(404);
		});

		it("returns 403 on staff-only forum for anonymous/regular users and 200 for admin", async () => {
			const staffVis = makePublicVisRow({ visibility: "staff" });
			const anon = createMockDb({
				postRow: { id: 50, thread_id: 671274, position: 5, invisible: 0 },
				visRow: staffVis,
			});
			expect(
				(await postHandler.locate(makeRequest("/api/v1/posts/50/locate"), makeEnv(anon.db))).status,
			).toBe(403);

			const adminToken = await createJwtForRole(UserRole.Admin, 1);
			const admin = createMockDb({
				postRow: { id: 50, thread_id: 671274, position: 5, invisible: 0 },
				visRow: staffVis,
				userRole: UserRole.Admin,
			});
			expect(
				(
					await postHandler.locate(
						makeRequest("/api/v1/posts/50/locate", adminToken),
						makeEnv(admin.db),
					)
				).status,
			).toBe(200);
		});

		it("returns 403 on members-only forum for anonymous and 200 for logged-in user", async () => {
			const membersVis = makePublicVisRow({ visibility: "members" });
			const anon = createMockDb({
				postRow: { id: 50, thread_id: 671274, position: 5, invisible: 0 },
				visRow: membersVis,
			});
			expect(
				(await postHandler.locate(makeRequest("/api/v1/posts/50/locate"), makeEnv(anon.db))).status,
			).toBe(403);

			const userToken = await createJwtForRole(UserRole.User, OTHER_USER_ID);
			const member = createMockDb({
				postRow: { id: 50, thread_id: 671274, position: 5, invisible: 0 },
				visRow: membersVis,
				userRole: UserRole.User,
			});
			expect(
				(
					await postHandler.locate(
						makeRequest("/api/v1/posts/50/locate", userToken),
						makeEnv(member.db),
					)
				).status,
			).toBe(200);
		});
	});
});
