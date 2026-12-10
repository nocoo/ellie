import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/internal/memory-cache/route";
import { getMemoryRuntime } from "@/lib/memory-runtime";

const url = "http://localhost/api/internal/memory-cache";
const key = "local-memory-test-key";
function request(body: unknown, headers: Record<string, string> = {}): Request {
	return new Request(url, {
		method: "POST",
		headers: { "X-Ellie-Memory-Key": key, "Content-Type": "application/json", ...headers },
		body: JSON.stringify(body),
	});
}

beforeEach(() => {
	vi.stubEnv("MEMORY_CACHE_ADMIN_KEY", key);
	getMemoryRuntime().clear();
});
afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

describe("Web memory invalidation boundary", () => {
	it("requires its own configured secret for all mutations", async () => {
		vi.stubEnv("MEMORY_CACHE_ADMIN_KEY", "");
		const unconfigured = await POST(request({ action: "clear" }));
		expect(unconfigured.status).toBe(503);
		expect(unconfigured.headers.get("cache-control")).toBe("no-store");
		vi.stubEnv("MEMORY_CACHE_ADMIN_KEY", key);
		for (const headers of [{}, { "X-Ellie-Memory-Key": "wrong" }, { "X-API-Key": key }]) {
			const response = await POST(
				new Request(url, { method: "POST", headers, body: JSON.stringify({ action: "clear" }) }),
			);
			expect(response.status).toBe(401);
			expect(response.headers.get("cache-control")).toBe("no-store");
			expect(JSON.stringify(await response.json())).not.toContain(key);
		}
	});

	it("fences old instances before mutation and clears only selected display entries", async () => {
		const runtime = getMemoryRuntime();
		await runtime.read("forum-summary", "1", async () => 1);
		await runtime.read("forum-summary", "2", async () => 2);
		const stale = await POST(request({ instanceId: "old-instance", action: "clear" }));
		expect(stale.status).toBe(409);
		expect(runtime.inspect().entries).toHaveLength(2);
		for (const selectors of [
			{ family: "forum-summary", key: "1" },
			{ family: "forum-summary" },
			{},
		]) {
			const response = await POST(
				request({ instanceId: runtime.id, action: "clear", ...selectors }),
			);
			expect(response.status).toBe(200);
			expect(response.headers.get("cache-control")).toBe("no-store");
			expect(await response.json()).toEqual({ data: { ok: true } });
		}
		expect(runtime.inspect().entries).toHaveLength(0);
	});

	it("clears display caches statelessly without an instanceId", async () => {
		const runtime = getMemoryRuntime();
		await runtime.read("forum-summary", "1", async () => 1);
		const response = await POST(request({ action: "clear" }));
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ data: { ok: true } });
		expect(runtime.inspect().entries).toHaveLength(0);
	});

	it("rejects unknown mutations, oversized and malformed streamed bodies", async () => {
		for (const body of [
			{ action: "edit" },
			{ instanceId: getMemoryRuntime().id, action: "flush", family: "home-display" },
			{ padding: "x".repeat(4096) },
		]) {
			expect((await POST(request(body))).status).toBe(400);
		}
		expect(
			(
				await POST(
					new Request(url, { method: "POST", headers: { "X-Ellie-Memory-Key": key }, body: "{" }),
				)
			).status,
		).toBe(400);
	});

	it("requires writer configuration for flush and permits a configured empty flush", async () => {
		vi.stubEnv("WEB_STATISTICS_WRITE_KEY", "");
		const body = { instanceId: getMemoryRuntime().id, action: "flush" };
		expect((await POST(request(body))).status).toBe(503);
		vi.stubEnv("WEB_STATISTICS_WRITE_KEY", "local-writer");
		vi.stubEnv("WORKER_API_URL", "http://127.0.0.1:8787");
		expect((await POST(request(body))).status).toBe(200);
	});
});
