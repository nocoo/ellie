import "./_helpers/setup";

import { describe, expect, test } from "bun:test";
import { hashPassword } from "../../../apps/worker/src/lib/password";
import { createTestEnv, workerFetch } from "./_helpers/env";

const post = (env: { API_KEY: string }, path: string, body: unknown, ip = "127.0.0.1") =>
	workerFetch(env, path, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			"X-API-Key": env.API_KEY,
			"CF-Connecting-IP": ip,
		},
		body: JSON.stringify(body),
	});

describe("L2-fast: POST /api/v1/auth/login", () => {
	test("returns 400 for missing credentials", async () => {
		const env = createTestEnv();
		const res = await post(env, "/api/v1/auth/login", {});
		expect(res.status).toBe(400);
	});

	test("returns 4xx for invalid credentials", async () => {
		const env = createTestEnv();
		const res = await post(env, "/api/v1/auth/login", {
			username: "nonexistent_user_12345",
			password: "wrongpassword",
		});
		expect(res.status).toBeGreaterThanOrEqual(400);
		expect(res.status).toBeLessThan(500);
	});
});

describe("L2-fast: POST /api/v1/auth/register", () => {
	test("returns 400 for missing fields", async () => {
		const env = createTestEnv();
		const res = await post(env, "/api/v1/auth/register", {});
		expect(res.status).toBe(400);
	});

	test("returns 400 for invalid email", async () => {
		const env = createTestEnv();
		const res = await post(env, "/api/v1/auth/register", {
			username: "testuser",
			email: "invalid-email",
			password: "password123",
		});
		expect(res.status).toBe(400);
	});
});

describe("L2-fast: GET /api/v1/auth/check-username", () => {
	test("missing username param → 200 with available=false reason=invalid", async () => {
		const env = createTestEnv();
		const res = await workerFetch(env, "/api/v1/auth/check-username", {
			headers: { "X-API-Key": env.API_KEY },
		});
		expect(res.status).toBe(200);
		const data = (await res.json()) as { data?: { available?: boolean; reason?: string } };
		expect(data.data?.available).toBe(false);
		expect(data.data?.reason).toBe("invalid");
	});
});

describe("L2-fast: POST /api/v1/auth/refresh", () => {
	test("missing refresh token → 400", async () => {
		const env = createTestEnv();
		const res = await post(env, "/api/v1/auth/refresh", {});
		expect(res.status).toBe(400);
	});

	test("invalid refresh token → 400 or 401", async () => {
		const env = createTestEnv();
		const res = await post(env, "/api/v1/auth/refresh", { refreshToken: "invalid-token" });
		expect([400, 401]).toContain(res.status);
	});

	test("rotates atomically and revokes family on concurrent or sequential replay", async () => {
		const env = createTestEnv();
		const passwordHash = await hashPassword("secret-pass-123");
		env._sqlite
			.prepare(
				"INSERT INTO users (id, username, email, email_normalized, password_hash, password_salt, role, status) VALUES (1, 'alice', 'alice@example.com', 'alice@example.com', ?, '', 0, 0)",
			)
			.run(passwordHash);

		const loginRes = await post(env, "/api/v1/auth/login", {
			username: "alice",
			password: "secret-pass-123",
		});
		expect(loginRes.status).toBe(200);
		const loginBody = (await loginRes.json()) as { data: { refreshToken: string } };
		const t1 = loginBody.data.refreshToken;

		const race = await Promise.all([
			post(env, "/api/v1/auth/refresh", { refreshToken: t1 }),
			post(env, "/api/v1/auth/refresh", { refreshToken: t1 }),
			post(env, "/api/v1/auth/refresh", { refreshToken: t1 }),
		]);
		const ok = race.filter((r) => r.status === 200);
		expect(ok.length).toBeLessThanOrEqual(1);

		for (const winner of ok) {
			const winnerBody = (await winner.json()) as { data: { refreshToken: string } };
			const afterReplay = await post(env, "/api/v1/auth/refresh", {
				refreshToken: winnerBody.data.refreshToken,
			});
			expect(afterReplay.status).toBe(401);
		}
	});
});

describe("L2-fast: GET /api/v1/auth/me", () => {
	test("missing JWT → 401", async () => {
		const env = createTestEnv();
		const res = await workerFetch(env, "/api/v1/auth/me", {
			headers: { "X-API-Key": env.API_KEY },
		});
		expect(res.status).toBe(401);
	});
});
