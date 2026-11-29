// tests/integration/http/kv-monitor.test.ts — L2 Worker KV cache controls
// Covers:
//   POST /api/admin/kv/snapshot
//   GET  /api/admin/kv/overview
//   POST /api/admin/kv/refresh
//   POST /api/admin/kv/delete

import { describe, expect, test } from "bun:test";
import { adminGet, adminPost, workerFetch } from "../setup";

describe("L2: Worker Admin KV Cache Controls", () => {
	test("deletes a business cache key and refuses runtime-state deletion", async () => {
		const reset = await adminPost("/api/admin/kv/delete", {
			family: "settings:all",
			key: "settings:all",
		});
		expect(reset.status).toBe(200);
		expect(((await reset.json()) as { data: { outcome: string } }).data.outcome).toBe("deleted");

		const warm = await workerFetch("/api/v1/settings");
		expect(warm.status).toBe(200);
		await warm.json();

		const deletion = await adminPost("/api/admin/kv/delete", {
			family: "settings:all",
			key: "settings:all",
		});
		expect(deletion.status).toBe(200);
		const deleted = (await deletion.json()) as { data: { outcome: string; deletedKeys: string[] } };
		expect(deleted.data.outcome).toBe("deleted");
		expect(deleted.data.deletedKeys).toEqual(["settings:all"]);

		const runtimeRefusal = await adminPost("/api/admin/kv/delete", {
			family: "gen:thread:list:all",
			key: "thread:list:gen:all",
		});
		expect(runtimeRefusal.status).toBe(200);
		expect(((await runtimeRefusal.json()) as { data: { outcome: string } }).data.outcome).toBe(
			"not-allowed",
		);

		expect((await workerFetch("/api/v1/settings")).status).toBe(200);
	});

	test("snapshot capture rejects missing credentials and the forum API key", async () => {
		for (const headers of [{}, { "X-API-Key": "" }]) {
			const res = await workerFetch("/api/admin/kv/snapshot", { method: "POST", headers });
			expect([401, 403]).toContain(res.status);
		}
	});

	describe("GET /api/admin/kv/overview", () => {
		test("returns 200 with registry-derived family rows from the latest snapshot", async () => {
			const captured = await adminPost("/api/admin/kv/snapshot", {});
			expect(captured.status).toBe(200);
			const snapshot = (await captured.json()) as { data: { observedAt: number } };
			const res = await adminGet("/api/admin/kv/overview");
			expect(res.status).toBe(200);
			const body = (await res.json()) as {
				data?: { families?: Array<{ family: string }>; observedAt: number };
			};
			expect(body.data?.observedAt).toBe(snapshot.data.observedAt);
			const families = body.data?.families ?? [];
			expect(Array.isArray(families)).toBe(true);
			expect(families.length).toBeGreaterThan(0);
			expect(families.map((f) => f.family)).toContain("forum:tree:v2");
		});
	});

	describe("POST /api/admin/kv/refresh", () => {
		test("rejects action kind that does not match the family", async () => {
			const res = await adminPost("/api/admin/kv/refresh", {
				family: "forum:tree:v2",
				action: { kind: "bump-thread-list-all" },
			});
			expect(res.status).toBe(400);
			const body = (await res.json()) as { error?: { code?: string } };
			expect(body.error?.code).toBe("KV_ACTION_MISMATCH");
		});

		test("happy path: bump-forum-tree returns ok+newGen", async () => {
			const res = await adminPost("/api/admin/kv/refresh", {
				family: "forum:tree:v2",
				action: { kind: "bump-forum-tree" },
			});
			expect(res.status).toBe(200);
			const body = (await res.json()) as {
				data?: { ok?: boolean; newGen?: string };
			};
			expect(body.data?.ok).toBe(true);
			expect(typeof body.data?.newGen).toBe("string");
			expect((body.data?.newGen ?? "").length).toBeGreaterThan(0);
		});
	});
});
