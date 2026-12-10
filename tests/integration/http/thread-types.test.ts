import { describe, expect, test } from "bun:test";
import { adminDelete, adminGet, adminPatch, adminPost, workerFetch } from "../setup";

describe("L2: Worker thread-types API", () => {
	describe("GET /api/v1/forums/:forumId/thread-types", () => {
		test("returns 200 with the picker payload for a known forum", async () => {
			const res = await workerFetch("/api/v1/forums/1/thread-types");
			expect(res.status).toBe(200);
			const envelope = (await res.json()) as {
				data: {
					enabled: boolean;
					required: boolean;
					listable: boolean;
					prefix: boolean;
					types: unknown[];
				};
			};
			expect(typeof envelope.data.enabled).toBe("boolean");
			expect(Array.isArray(envelope.data.types)).toBe(true);
		});

		test("returns 404 for a non-existent forum", async () => {
			const res = await workerFetch("/api/v1/forums/9999999/thread-types");
			expect(res.status).toBe(404);
		});
	});

	describe("GET /api/admin/forums/:forumId/thread-types", () => {
		test("returns 200 with admin DTO list for a known forum", async () => {
			const res = await adminGet("/api/admin/forums/1/thread-types");
			expect(res.status).toBe(200);
			const envelope = (await res.json()) as {
				data: {
					forumId: number;
					config: {
						enabled: boolean;
						required: boolean;
						listable: boolean;
						prefix: boolean;
					};
					types: unknown[];
				};
			};
			expect(envelope.data.forumId).toBe(1);
			expect(typeof envelope.data.config.enabled).toBe("boolean");
			expect(Array.isArray(envelope.data.types)).toBe(true);
		});

		test("returns 404 for a non-existent forum", async () => {
			const res = await adminGet("/api/admin/forums/9999999/thread-types");
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/admin/forums/:forumId/thread-types", () => {
		test("returns 400 for missing name", async () => {
			const res = await adminPost("/api/admin/forums/1/thread-types", {});
			expect(res.status).toBe(400);
		});

		test("returns 400 for unknown body fields (strict whitelist)", async () => {
			const res = await adminPost("/api/admin/forums/1/thread-types", {
				name: "valid",
				bogusField: "x",
			});
			expect(res.status).toBe(400);
		});

		test("returns 404 for a non-existent forum", async () => {
			const res = await adminPost("/api/admin/forums/9999999/thread-types", {
				name: "ignored",
			});
			expect(res.status).toBe(404);
		});
	});

	describe("PATCH /api/admin/forums/:forumId/thread-types/reorder", () => {
		test("returns 400 for missing/invalid body", async () => {
			const res = await adminPatch("/api/admin/forums/1/thread-types/reorder", {});
			expect(res.status).toBe(400);
		});
	});

	describe("PATCH /api/admin/forums/:forumId/thread-types-config", () => {
		test("returns 404 for a non-existent forum", async () => {
			const res = await adminPatch("/api/admin/forums/9999999/thread-types-config", {
				enabled: false,
			});
			expect(res.status).toBe(404);
		});

		test("returns 400 for an invalid flag type", async () => {
			const res = await adminPatch("/api/admin/forums/1/thread-types-config", { enabled: "yes" });
			expect(res.status).toBe(400);
		});
	});

	describe("PATCH /api/admin/forum-thread-types/:id", () => {
		test("returns 404 for a non-existent thread type", async () => {
			const res = await adminPatch("/api/admin/forum-thread-types/9999999", { name: "ignored" });
			expect(res.status).toBe(404);
		});
	});

	describe("DELETE /api/admin/forum-thread-types/:id", () => {
		test("returns 404 for a non-existent thread type", async () => {
			const res = await adminDelete("/api/admin/forum-thread-types/9999999");
			expect(res.status).toBe(404);
		});
	});
});
