import "./_helpers/setup";

import { describe, expect, test } from "bun:test";
import { computeCodeHmac } from "../../../apps/worker/src/lib/email-verify";
import { createJwt } from "../../../apps/worker/src/lib/jwt";
import { createTestEnv, workerFetch } from "./_helpers/env";

const json = (env: { API_KEY: string }, method: string, path: string, body: unknown) =>
	workerFetch(env, path, {
		method,
		headers: { "Content-Type": "application/json", "X-API-Key": env.API_KEY },
		body: JSON.stringify(body),
	});

describe("L2-fast: POST /api/v1/threads", () => {
	test("missing JWT → 401", async () => {
		const env = createTestEnv();
		const res = await json(env, "POST", "/api/v1/threads", {
			forumId: 1,
			title: "x",
			content: "y",
		});
		expect(res.status).toBe(401);
	});
});

describe("L2-fast: POST /api/v1/posts", () => {
	test("missing JWT → 401", async () => {
		const env = createTestEnv();
		const res = await json(env, "POST", "/api/v1/posts", {
			threadId: 1,
			content: "hi",
		});
		expect(res.status).toBe(401);
	});
});

describe("L2-fast: PATCH /api/v1/users/me", () => {
	test("missing JWT → 401", async () => {
		const env = createTestEnv();
		const res = await json(env, "PATCH", "/api/v1/users/me", { displayName: "x" });
		expect(res.status).toBe(401);
	});
});

describe("L2-fast: POST /api/v1/users/me/password", () => {
	test("missing JWT → 401", async () => {
		const env = createTestEnv();
		const res = await json(env, "POST", "/api/v1/users/me/password", {
			oldPassword: "x",
			newPassword: "y",
		});
		expect(res.status).toBe(401);
	});
});

describe("L2-fast: DELETE /api/v1/me/posts/:id", () => {
	test("missing JWT → 401", async () => {
		const env = createTestEnv();
		const res = await workerFetch(env, "/api/v1/me/posts/1", {
			method: "DELETE",
			headers: { "X-API-Key": env.API_KEY },
		});
		expect(res.status).toBe(401);
	});
});

describe("L2-fast: DELETE /api/v1/me/threads/:id", () => {
	test("missing JWT → 401", async () => {
		const env = createTestEnv();
		const res = await workerFetch(env, "/api/v1/me/threads/1", {
			method: "DELETE",
			headers: { "X-API-Key": env.API_KEY },
		});
		expect(res.status).toBe(401);
	});
});

describe("L2-fast: POST /api/v1/users/me/email/verify", () => {
	test("atomically enforces 5-attempt lockout under concurrent wrong codes", async () => {
		const env = createTestEnv();
		const now = Math.floor(Date.now() / 1000);
		env._sqlite
			.prepare(
				"INSERT INTO users (id, username, email, email_normalized, role, status, email_verified_at) VALUES (7, 'alice', '', '', 0, 0, 0)",
			)
			.run();
		const hmac = await computeCodeHmac(
			env.EMAIL_VERIFY_HMAC_KEY as string,
			7,
			"alice@example.com",
			"654321",
		);
		env._sqlite
			.prepare(
				"INSERT INTO email_verification_codes (user_id, code_hmac, pending_email, pending_email_normalized, attempts, expires_at, last_sent_at) VALUES (7, ?, 'alice@example.com', 'alice@example.com', 0, ?, ?)",
			)
			.run(hmac, now + 900, now);

		const jwt = await createJwt({ userId: 7, role: 0, exp: now + 3600 }, env.JWT_SECRET);
		const results = await Promise.all(
			Array.from({ length: 8 }, (_, idx) =>
				workerFetch(env, "/api/v1/users/me/email/verify", {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"X-API-Key": env.API_KEY,
						Authorization: `Bearer ${jwt}`,
					},
					body: JSON.stringify({
						email: "alice@example.com",
						code: String(idx).padStart(6, "0"),
					}),
				}),
			),
		);
		const codes = (await Promise.all(results.map((r) => r.json()))).map(
			(b) => (b as { error: { code: string } }).error.code,
		);
		expect(codes.filter((c) => c === "CODE_INVALID")).toHaveLength(4);
		expect(codes.filter((c) => c === "CODE_LOCKED")).toHaveLength(4);

		const rightAfterLock = await workerFetch(env, "/api/v1/users/me/email/verify", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"X-API-Key": env.API_KEY,
				Authorization: `Bearer ${jwt}`,
			},
			body: JSON.stringify({ email: "alice@example.com", code: "654321" }),
		});
		expect(rightAfterLock.status).toBe(403);
		expect(((await rightAfterLock.json()) as { error: { code: string } }).error.code).toBe(
			"CODE_LOCKED",
		);
	});
});
