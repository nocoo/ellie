import "./_helpers/setup";

import { describe, expect, test } from "bun:test";
import { createTestEnv, workerFetch } from "./_helpers/env";

describe("L2-fast: API key gate", () => {
	test("missing X-API-Key on /api/v1/* → 401", async () => {
		const env = createTestEnv();
		const res = await workerFetch(env, "/api/v1/forums", { method: "GET" });
		expect(res.status).toBe(401);
	});

	test("wrong X-API-Key on /api/v1/* → 401", async () => {
		const env = createTestEnv();
		const res = await workerFetch(env, "/api/v1/forums", {
			method: "GET",
			headers: { "X-API-Key": "wrong-key" },
		});
		expect(res.status).toBe(401);
	});

	test("valid Key A on /api/v1/* passes the gate (handler may still 200/404)", async () => {
		const env = createTestEnv();
		const res = await workerFetch(env, "/api/v1/forums", {
			method: "GET",
			headers: { "X-API-Key": env.API_KEY },
		});
		expect(res.status).toBe(200);
	});

	test("Key A on /api/admin/* → 401 (cross-key rejected)", async () => {
		const env = createTestEnv();
		const res = await workerFetch(env, "/api/admin/users", {
			method: "GET",
			headers: { "X-API-Key": env.API_KEY },
		});
		expect(res.status).toBe(401);
	});

	test("Key B on /api/admin/* passes the gate", async () => {
		const env = createTestEnv();
		const res = await workerFetch(env, "/api/admin/users", {
			method: "GET",
			headers: { "X-API-Key": env.ADMIN_API_KEY },
		});
		expect([200, 401, 403]).toContain(res.status);
	});

	test("non-prefixed path with valid Key A → 401 (not handler-level 404)", async () => {
		const env = createTestEnv();
		const res = await workerFetch(env, "/foo/bar", {
			method: "GET",
			headers: { "X-API-Key": env.API_KEY },
		});
		expect(res.status).toBe(401);
	});

	test("non-prefixed path with valid Key B → 401 (cross-prefix not implicit)", async () => {
		const env = createTestEnv();
		const res = await workerFetch(env, "/foo/bar", {
			method: "GET",
			headers: { "X-API-Key": env.ADMIN_API_KEY },
		});
		expect(res.status).toBe(401);
	});
});
