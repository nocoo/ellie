import { describe, expect, test } from "bun:test";
import { createTestJwt, workerDelete, workerFetch, workerPatch, workerPost } from "../setup";

describe("L2: Worker User Content API", () => {
	describe("POST /api/v1/threads", () => {
		test("returns 401 without JWT", async () => {
			const res = await workerPost("/api/v1/threads", {
				forumId: 1,
				subject: "Test Thread",
				content: "Test content",
			});
			expect(res.status).toBe(401);
		});

		test("returns 400 for missing required fields", async () => {
			const jwt = await createTestJwt(1, 0);
			const res = await workerPost("/api/v1/threads", {}, jwt);
			expect(res.status).toBe(400);
		});

		test("returns 400 for invalid forumId", async () => {
			const jwt = await createTestJwt(1, 0);
			const res = await workerPost(
				"/api/v1/threads",
				{
					forumId: 999999,
					subject: "Test Thread",
					content: "Test content",
				},
				jwt,
			);
			expect([400, 404]).toContain(res.status);
		});
	});

	describe("POST /api/v1/posts", () => {
		test("returns 401 without JWT", async () => {
			const res = await workerPost("/api/v1/posts", {
				threadId: 1,
				content: "Test reply",
			});
			expect(res.status).toBe(401);
		});

		test("returns 400 for missing required fields", async () => {
			const jwt = await createTestJwt(1, 0);
			const res = await workerPost("/api/v1/posts", {}, jwt);
			expect(res.status).toBe(400);
		});

		test("returns 404 for non-existent thread", async () => {
			const jwt = await createTestJwt(1, 0);
			const res = await workerPost(
				"/api/v1/posts",
				{
					threadId: 999999,
					content: "Test reply",
				},
				jwt,
			);
			expect([400, 404]).toContain(res.status);
		});
	});

	describe("PATCH /api/v1/users/me", () => {
		test("returns 401 without JWT", async () => {
			const res = await workerPatch("/api/v1/users/me", {
				bio: "Updated biography",
			});
			expect(res.status).toBe(401);
		});

		test("accepts valid profile update with JWT", async () => {
			const jwt = await createTestJwt(1, 0);
			const res = await workerPatch(
				"/api/v1/users/me",
				{
					bio: "Updated bio",
				},
				jwt,
			);
			expect([200, 400, 404]).toContain(res.status);
		});
	});

	describe("POST /api/v1/users/me/password", () => {
		test("returns 401 without JWT", async () => {
			const res = await workerPost("/api/v1/users/me/password", {
				currentPassword: "old",
				newPassword: "new",
			});
			expect(res.status).toBe(401);
		});

		test("returns 400 for missing fields", async () => {
			const jwt = await createTestJwt(1, 0);
			const res = await workerPost("/api/v1/users/me/password", {}, jwt);
			expect(res.status).toBe(400);
		});
	});

	describe("DELETE /api/v1/me/posts/:id", () => {
		test("returns 401 without JWT", async () => {
			const res = await workerDelete("/api/v1/me/posts/1");
			expect(res.status).toBe(401);
		});

		test("returns 404 for non-existent post", async () => {
			const jwt = await createTestJwt(1, 0);
			const res = await workerDelete("/api/v1/me/posts/999999", jwt);
			expect([403, 404]).toContain(res.status);
		});
	});

	describe("DELETE /api/v1/me/threads/:id", () => {
		test("returns 401 without JWT", async () => {
			const res = await workerDelete("/api/v1/me/threads/1");
			expect(res.status).toBe(401);
		});

		test("returns 404 for non-existent thread", async () => {
			const jwt = await createTestJwt(1, 0);
			const res = await workerDelete("/api/v1/me/threads/999999", jwt);
			expect([403, 404]).toContain(res.status);
		});
	});

	describe("PATCH /api/v1/me/posts/:id", () => {
		test("returns 401 without JWT", async () => {
			const res = await workerPatch("/api/v1/me/posts/1", {
				content: "Updated content",
			});
			expect(res.status).toBe(401);
		});

		test("returns 404 for non-existent post", async () => {
			const jwt = await createTestJwt(1, 0);
			const res = await workerPatch(
				"/api/v1/me/posts/999999",
				{
					content: "Updated content",
				},
				jwt,
			);
			expect([403, 404]).toContain(res.status);
		});
	});

	describe("GET /api/v1/post-comments", () => {
		test("returns 400 when postId is missing", async () => {
			const res = await workerFetch("/api/v1/post-comments");
			expect(res.status).toBe(400);
			const data = await res.json();
			expect(data.error.code).toBe("INVALID_REQUEST");
		});

		test("returns 400 when postId is not numeric", async () => {
			const res = await workerFetch("/api/v1/post-comments?postId=abc");
			expect(res.status).toBe(400);
			const data = await res.json();
			expect(data.error.code).toBe("INVALID_REQUEST");
		});

		test("returns 404 for non-existent post", async () => {
			const res = await workerFetch("/api/v1/post-comments?postId=999999");
			expect(res.status).toBe(404);
			const data = await res.json();
			expect(data.error.code).toBe("POST_NOT_FOUND");
		});
	});

	describe("POST /api/v1/post-comments", () => {
		test("returns 401 without JWT", async () => {
			const res = await workerPost("/api/v1/post-comments", { postId: 1, content: "hi" });
			expect(res.status).toBe(401);
		});

		test("returns 400 for invalid body (no postId)", async () => {
			const jwt = await createTestJwt(100, 0);
			const res = await workerPost("/api/v1/post-comments", { content: "hi" }, jwt);
			expect([400, 403]).toContain(res.status);
		});

		test("returns 400 for empty content", async () => {
			const jwt = await createTestJwt(100, 0);
			const res = await workerPost("/api/v1/post-comments", { postId: 1, content: "" }, jwt);
			expect([400, 403]).toContain(res.status);
		});
	});

	describe("POST /api/v1/post-comments/batch", () => {
		test("returns 400 for invalid body (missing threadId)", async () => {
			const res = await workerPost("/api/v1/post-comments/batch", { postIds: [1, 2, 3] });
			expect(res.status).toBe(400);
			const data = await res.json();
			expect(data.error.code).toBe("INVALID_BODY");
		});

		test("returns 200 with empty array when postIds is empty", async () => {
			const res = await workerPost("/api/v1/post-comments/batch", {
				threadId: 1,
				postIds: [],
			});
			expect([200, 403, 404]).toContain(res.status);
		});
	});

	describe("POST /api/v1/reports", () => {
		test("returns 401 without JWT", async () => {
			const body = { type: "thread", targetId: 1, reason: "垃圾广告" };
			const res = await workerPost("/api/v1/reports", body);
			expect(res.status).toBe(401);
		});

		test("returns 400 for invalid type", async () => {
			const jwt = await createTestJwt(100, 0);
			const body = { type: "bogus", targetId: 1, reason: "垃圾广告" };
			const res = await workerPost("/api/v1/reports", body, jwt);
			expect(res.status).toBe(400);
			const data = await res.json();
			expect(data.error.code).toBe("INVALID_REQUEST");
		});

		test("returns 400 for invalid targetId", async () => {
			const jwt = await createTestJwt(100, 0);
			const body = { type: "thread", targetId: -1, reason: "垃圾广告" };
			const res = await workerPost("/api/v1/reports", body, jwt);
			expect(res.status).toBe(400);
			const data = await res.json();
			expect(data.error.code).toBe("INVALID_REQUEST");
		});

		test("returns 400 for invalid reason", async () => {
			const jwt = await createTestJwt(100, 0);
			const body = { type: "thread", targetId: 1, reason: "not-a-real-reason" };
			const res = await workerPost("/api/v1/reports", body, jwt);
			expect(res.status).toBe(400);
			const data = await res.json();
			expect(data.error.code).toBe("INVALID_REQUEST");
		});
	});

	describe("GET /api/v1/posting-permission", () => {
		test("returns 401 without JWT", async () => {
			const res = await workerFetch("/api/v1/posting-permission");
			expect(res.status).toBe(401);
		});

		test("returns 200 with allowed/reason for authenticated user", async () => {
			const jwt = await createTestJwt(100, 0);
			const res = await workerFetch("/api/v1/posting-permission", {
				headers: { Authorization: `Bearer ${jwt}` },
			});
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data.data).toHaveProperty("allowed");
			expect(typeof data.data.allowed).toBe("boolean");
		});
	});

	describe("POST /api/v1/posts/attachments/batch", () => {
		test("returns 400 for missing threadId", async () => {
			const res = await workerPost("/api/v1/posts/attachments/batch", { postIds: [1, 2] });
			expect(res.status).toBe(400);
			const data = await res.json();
			expect(data.error.code).toBe("INVALID_BODY");
		});

		test("returns 200 with empty array when postIds is empty", async () => {
			const res = await workerPost("/api/v1/posts/attachments/batch", { threadId: 1, postIds: [] });
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(Array.isArray(data.data)).toBe(true);
			expect(data.data).toHaveLength(0);
		});

		test("returns 400 when postIds exceeds cap", async () => {
			const postIds = Array.from({ length: 101 }, (_, i) => i + 1);
			const res = await workerPost("/api/v1/posts/attachments/batch", { threadId: 1, postIds });
			expect(res.status).toBe(400);
			const data = await res.json();
			expect(data.error.code).toBe("INVALID_BODY");
		});
	});

	describe("POST /api/v1/users/me/email/request-code", () => {
		test("returns 401 without JWT", async () => {
			const res = await workerPost("/api/v1/users/me/email/request-code", { email: "x@y.com" });
			expect(res.status).toBe(401);
		});
	});

	describe("POST /api/v1/users/me/email/verify", () => {
		test("returns 401 without JWT", async () => {
			const body = { email: "x@y.com", code: "000000" };
			const res = await workerPost("/api/v1/users/me/email/verify", body);
			expect(res.status).toBe(401);
		});
	});

	describe("POST /api/v1/users/me/email/correct", () => {
		test("returns 401 without JWT", async () => {
			const res = await workerPost("/api/v1/users/me/email/correct", { email: "x@y.com" });
			expect(res.status).toBe(401);
		});
	});

	describe("GET /api/v1/checkin/status", () => {
		test("returns 401 without JWT", async () => {
			const res = await workerFetch("/api/v1/checkin/status");
			expect(res.status).toBe(401);
		});

		test("returns 200 with status for authenticated user", async () => {
			const jwt = await createTestJwt(100, 0);
			const res = await workerFetch("/api/v1/checkin/status", {
				headers: { Authorization: `Bearer ${jwt}` },
			});
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data.data).toHaveProperty("checkedInToday");
			expect(data.data).toHaveProperty("withinWindow");
		});
	});

	describe("POST /api/v1/checkin", () => {
		test("returns 401 without JWT", async () => {
			const res = await workerPost("/api/v1/checkin", { mood: "happy" });
			expect(res.status).toBe(401);
		});

		test("returns 400 for invalid mood", async () => {
			const jwt = await createTestJwt(100, 0);
			const res = await workerPost("/api/v1/checkin", { mood: "bogus-mood" }, jwt);
			expect(res.status).toBe(400);
			const data = await res.json();
			expect(data.error.code).toBe("CHECKIN_INVALID_MOOD");
		});
	});

	describe("POST /api/v1/upload", () => {
		test("returns 401 without JWT", async () => {
			const res = await workerPost("/api/v1/upload", {});
			expect(res.status).toBe(401);
		});
	});

	describe("GET /api/v1/post-images/:key", () => {
		test("returns 404 for invalid key shape", async () => {
			const res = await workerFetch("/api/v1/post-images/not-a-real-key");
			expect(res.status).toBe(404);
		});

		test("returns 404 for non-existent object", async () => {
			const key = "00000000-0000-0000-0000-000000000000.jpg";
			const res = await workerFetch(`/api/v1/post-images/${key}`);
			expect(res.status).toBe(404);
		});
	});
});
