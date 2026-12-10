import { describe, expect, test } from "bun:test";
import { createTestJwt, workerFetch, workerPost } from "../setup";

describe("L2: Worker post-rating API", () => {
	describe("POST /api/v1/posts/:postId/rate", () => {
		test("returns 401 without JWT", async () => {
			const res = await workerPost("/api/v1/posts/1/rate", {
				dimension: "credits",
				score: 1,
			});
			expect(res.status).toBe(401);
		});

		test("returns 4xx for an invalid body when authenticated", async () => {
			const jwt = await createTestJwt(3, 0);
			const res = await workerPost("/api/v1/posts/1/rate", {}, jwt);
			expect(res.status).toBeGreaterThanOrEqual(400);
			expect(res.status).toBeLessThan(500);
		});
	});

	describe("GET /api/v1/posts/:postId/ratings", () => {
		test("returns 404 for a non-existent post", async () => {
			const res = await workerFetch("/api/v1/posts/9999999/ratings");
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/v1/posts/:postId/ratings/:ratingId/revoke", () => {
		test("returns 401 without JWT", async () => {
			const res = await workerPost("/api/v1/posts/1/ratings/1/revoke", {});
			expect(res.status).toBe(401);
		});

		test("returns 403 for a regular user (admin-only)", async () => {
			const jwt = await createTestJwt(3, 0);
			const res = await workerPost("/api/v1/posts/1/ratings/1/revoke", {}, jwt);
			expect([403, 404]).toContain(res.status);
		});
	});
});
