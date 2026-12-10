import { describe, expect, it, vi } from "vitest";
import { login, logout, me, refresh } from "../../../src/handlers/auth";
import type { Env } from "../../../src/lib/env";
import { hashPassword } from "../../../src/lib/password";
import { createJwtForRole, makeD1UserRow } from "../../helpers";

function createMockDb(overrides: { firstResult?: unknown; runResult?: { success: boolean } } = {}) {
	const runSpy = vi.fn(() => Promise.resolve(overrides.runResult ?? { success: true }));
	const firstSpy = vi.fn(() => Promise.resolve(overrides.firstResult ?? null));
	const bindSpy = vi.fn((..._args: unknown[]) => ({ first: firstSpy, run: runSpy }));
	const prepareSpy = vi.fn((_sql: string) => ({ bind: bindSpy }));
	return {
		prepareSpy,
		bindSpy,
		firstSpy,
		runSpy,
		db: { prepare: prepareSpy } as unknown as D1Database,
	};
}

function makeAuthEnv(
	opts: {
		firstResult?: unknown;
		kvStore?: Map<string, string>;
		kvGet?: (key: string) => Promise<string | null>;
	} = {},
) {
	const { db, prepareSpy, bindSpy, firstSpy, runSpy } = createMockDb({
		firstResult: opts.firstResult,
	});
	const kvStore = opts.kvStore ?? new Map<string, string>();
	const kvGetSpy = vi.fn(
		opts.kvGet ?? ((key: string) => Promise.resolve(kvStore.get(key) ?? null)),
	);
	const kvPutSpy = vi.fn((key: string, value: string, _opts?: { expirationTtl?: number }) => {
		kvStore.set(key, value);
		return Promise.resolve();
	});
	const kvDeleteSpy = vi.fn((key: string) => {
		kvStore.delete(key);
		return Promise.resolve();
	});
	const env: Env = {
		API_KEY: "test-api-key",
		DB: db,
		ENVIRONMENT: "test",
		JWT_SECRET: "test-secret-key-for-jwt-hs256",
		KV: { get: kvGetSpy, put: kvPutSpy, delete: kvDeleteSpy } as unknown as KVNamespace,
	};
	return { env, prepareSpy, bindSpy, firstSpy, runSpy, kvGetSpy, kvPutSpy, kvDeleteSpy, kvStore };
}

function loginReq(body: Record<string, unknown> | string) {
	return new Request("https://example.com/api/v1/auth/login", {
		method: "POST",
		body: typeof body === "string" ? body : JSON.stringify(body),
		headers: { "Content-Type": "application/json", "CF-Connecting-IP": "127.0.0.1" },
	});
}

function refreshReq(body: Record<string, unknown> | string) {
	return new Request("https://example.com/api/v1/auth/refresh", {
		method: "POST",
		body: typeof body === "string" ? body : JSON.stringify(body),
		headers: { "Content-Type": "application/json" },
	});
}

function logoutReq(body: Record<string, unknown>) {
	return new Request("https://example.com/api/v1/auth/logout", {
		method: "DELETE",
		body: JSON.stringify(body),
		headers: { "Content-Type": "application/json" },
	});
}

function decodeJwtPayload(token: string) {
	const parts = token.split(".");
	expect(parts).toHaveLength(3);
	const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
	return JSON.parse(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4))) as Record<string, unknown>;
}

describe("auth handlers", () => {
	describe("login", () => {
		it.each<[string, Record<string, unknown> | string, number, string]>([
			["missing password", { username: "test" }, 400, "INVALID_REQUEST"],
			["missing username", { password: "test" }, 400, "INVALID_REQUEST"],
			["empty body", {}, 400, "INVALID_REQUEST"],
			["empty password string", { username: "newuser", password: "" }, 400, "INVALID_REQUEST"],
			["malformed JSON", "invalid json", 500, "INTERNAL_ERROR"],
		])("rejects %s", async (_name, body, status, code) => {
			const { env } = makeAuthEnv();
			const res = await login(loginReq(body), env);
			expect(res.status).toBe(status);
			expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
		});

		it("returns 429 when IP is locked out for 24 hours without hitting DB", async () => {
			const { env, prepareSpy, kvGetSpy } = makeAuthEnv({
				kvGet: (key) => Promise.resolve(key.startsWith("login-lockout-ip:") ? "1" : null),
			});
			const res = await login(loginReq({ username: "testuser", password: "pass" }), env);
			expect(res.status).toBe(429);
			expect(((await res.json()) as { error: { code: string } }).error.code).toBe("RATE_LIMITED");
			expect(prepareSpy).not.toHaveBeenCalled();
			expect(kvGetSpy).toHaveBeenCalledExactlyOnceWith("login-lockout-ip:127.0.0.1");
		});

		it("returns 429 and triggers 24h IP lockout after 5 failed attempts", async () => {
			const { env, prepareSpy, kvGetSpy, kvPutSpy } = makeAuthEnv({
				kvGet: (key) => Promise.resolve(key.startsWith("login-ip:") ? "5" : null),
			});
			const res = await login(loginReq({ username: "testuser", password: "wrong" }), env);
			expect(res.status).toBe(429);
			const data = (await res.json()) as { error: { code: string; details?: { message: string } } };
			expect(data.error.code).toBe("RATE_LIMITED");
			expect(data.error.details?.message).toContain("24 hours");
			expect(prepareSpy).not.toHaveBeenCalled();
			expect(kvGetSpy).toHaveBeenCalledTimes(2);
			const lockoutCalls = kvPutSpy.mock.calls.filter((call) =>
				String(call[0]).startsWith("login-lockout-"),
			);
			expect(lockoutCalls).toHaveLength(1);
		});

		it.each<[string, Record<string, unknown> | null, string, number, string]>([
			["user not found", null, "wrong", 401, "INVALID_CREDENTIALS"],
			[
				"banned user",
				{
					id: 1,
					username: "banned",
					password_hash: "hash",
					password_salt: "",
					role: 0,
					status: -1,
				},
				"pass",
				403,
				"USER_BANNED",
			],
			[
				"wrong Discuz password",
				{
					id: 10,
					username: "olduser",
					password_hash: "wrong_stored_hash",
					password_salt: "abcdef",
					role: 0,
					status: 0,
				},
				"wrong_password",
				401,
				"INVALID_CREDENTIALS",
			],
			[
				"empty password_hash (corrupt DB state)",
				{ id: 100, username: "newuser", password_hash: "", password_salt: "", role: 0, status: 0 },
				"any_password",
				401,
				"INVALID_CREDENTIALS",
			],
			[
				"malformed password_hash without dot separator",
				{
					id: 100,
					username: "newuser",
					password_hash: "not_a_valid_pbkdf2_hash",
					password_salt: "",
					role: 0,
					status: 0,
				},
				"any_password",
				401,
				"INVALID_CREDENTIALS",
			],
		])("rejects %s", async (_name, user, password, status, code) => {
			const { env } = makeAuthEnv({ firstResult: user });
			const res = await login(loginReq({ username: "u", password }), env);
			expect(res.status).toBe(status);
			expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
		});

		it("rejects wrong PBKDF2 password and accepts matching PBKDF2 password", async () => {
			const storedHash = await hashPassword("my_secure_pass_123");
			const user = {
				id: 100,
				username: "newuser",
				password_hash: storedHash,
				password_salt: "",
				role: 0,
				status: 0,
			};

			const failRes = await login(
				loginReq({ username: "newuser", password: "totally_wrong_password" }),
				makeAuthEnv({ firstResult: user }).env,
			);
			expect(failRes.status).toBe(401);
			expect(((await failRes.json()) as { error: { code: string } }).error.code).toBe(
				"INVALID_CREDENTIALS",
			);

			const okRes = await login(
				loginReq({ username: "newuser", password: "my_secure_pass_123" }),
				makeAuthEnv({ firstResult: user }).env,
			);
			expect(okRes.status).toBe(200);
			expect(
				((await okRes.json()) as { data: { user: { userId: number } } }).data.user.userId,
			).toBe(100);
		});

		it("logs in with PBKDF2, returns valid JWT/meta/CORS, updates last_login, and stores 30-day refresh token", async () => {
			const password = "correct_password";
			const storedHash = await hashPassword(password);
			const { env, prepareSpy, kvPutSpy } = makeAuthEnv({
				firstResult: {
					id: 42,
					username: "testuser",
					password_hash: storedHash,
					password_salt: "",
					role: 2,
					status: 0,
				},
			});

			const res = await login(loginReq({ username: "testuser", password }), env);
			expect(res.status).toBe(200);
			expect(res.headers.get("Content-Type")).toBe("application/json");
			expect(res.headers.get("Access-Control-Allow-Methods")).toBe(
				"GET, POST, PATCH, DELETE, OPTIONS",
			);

			const data = (await res.json()) as {
				data: {
					token: string;
					refreshToken: string;
					user: { userId: number; username: string; role: number };
				};
				meta: { timestamp: number; requestId: string };
			};
			expect(typeof data.data.token).toBe("string");
			expect(typeof data.data.refreshToken).toBe("string");
			expect(data.data.user).toEqual({ userId: 42, username: "testuser", role: 2 });
			expect(data.meta.timestamp).toBeDefined();
			expect(data.meta.requestId).toBeDefined();

			const payload = decodeJwtPayload(data.data.token);
			expect(payload.userId).toBe(42);
			expect(payload.role).toBe(2);
			expect(payload.exp).toBeDefined();
			expect(payload.iat).toBeDefined();

			expect(prepareSpy).toHaveBeenCalledTimes(2);
			expect((prepareSpy.mock.calls[1] as [string])[0]).toContain("UPDATE users SET last_login");

			expect(kvPutSpy).toHaveBeenCalledTimes(1);
			const [key, _val, opts] = kvPutSpy.mock.calls[0] as [
				string,
				string,
				{ expirationTtl: number },
			];
			expect(key).toMatch(/^refresh:/);
			expect(opts.expirationTtl).toBe(30 * 24 * 60 * 60);
		});

		it("logs in with Discuz MD5 password and triggers silent password upgrade", async () => {
			const { MD5 } = await import("crypto-js");
			const finalHash = MD5(`${MD5("password123").toString()}abcdef`).toString();
			const { env, prepareSpy, kvPutSpy } = makeAuthEnv({
				firstResult: {
					id: 10,
					username: "olduser",
					password_hash: finalHash,
					password_salt: "abcdef",
					role: 1,
					status: 0,
				},
			});

			const res = await login(loginReq({ username: "olduser", password: "password123" }), env);
			expect(res.status).toBe(200);
			const data = (await res.json()) as {
				data: { token: string; user: { userId: number; role: number } };
			};
			expect(data.data.token).toBeDefined();
			expect(data.data.user.userId).toBe(10);
			expect(data.data.user.role).toBe(1);
			expect(prepareSpy).toHaveBeenCalledTimes(3);
			expect(kvPutSpy).toHaveBeenCalled();
		});
	});

	describe("refresh", () => {
		it.each<[string, Record<string, unknown> | string, number, string, string?]>([
			["missing refreshToken", {}, 400, "INVALID_REQUEST", "refreshToken is required"],
			["empty string refreshToken", { refreshToken: "" }, 400, "INVALID_REQUEST"],
			["non-string refreshToken", { refreshToken: 12345 }, 400, "INVALID_REQUEST"],
			["malformed JSON", "invalid json", 500, "INTERNAL_ERROR"],
			["unknown refreshToken", { refreshToken: "invalid-token" }, 401, "INVALID_REFRESH_TOKEN"],
		])("rejects %s", async (_name, body, status, code, message) => {
			const { env } = makeAuthEnv({
				firstResult: { id: 1, username: "test", role: 0, status: 0 },
			});
			const res = await refresh(refreshReq(body), env);
			expect(res.status).toBe(status);
			const data = (await res.json()) as { error: { code: string; details?: { message: string } } };
			expect(data.error.code).toBe(code);
			if (message) expect(data.error.details?.message).toBe(message);
		});

		it.each<[string, Record<string, unknown> | null, number, string]>([
			["deleted user", null, 401, "INVALID_REFRESH_TOKEN"],
			["banned user", { id: 123, username: "banned", role: 0, status: -1 }, 403, "USER_BANNED"],
		])("rejects %s and cleans up refresh token", async (_name, dbUser, status, code) => {
			const kvStore = new Map([["refresh:valid-token", "123"]]);
			const { env } = makeAuthEnv({ firstResult: dbUser, kvStore });
			const res = await refresh(refreshReq({ refreshToken: "valid-token" }), env);
			expect(res.status).toBe(status);
			expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
			expect(kvStore.get("refresh:valid-token")).toBeUndefined();
		});

		it("issues valid JWT, rotates refresh token, and includes meta + CORS headers", async () => {
			const kvStore = new Map([["refresh:old-token", "42"]]);
			const { env } = makeAuthEnv({
				firstResult: { id: 42, username: "testuser", role: 1, status: 0 },
				kvStore,
			});

			const res = await refresh(refreshReq({ refreshToken: "old-token" }), env);
			expect(res.status).toBe(200);
			expect(res.headers.get("Content-Type")).toBe("application/json");
			expect(res.headers.get("Access-Control-Allow-Methods")).toBe(
				"GET, POST, PATCH, DELETE, OPTIONS",
			);

			const body = (await res.json()) as {
				data: {
					token: string;
					refreshToken: string;
					user: { userId: number; username: string; role: number };
				};
				meta: { timestamp: number; requestId: string };
			};
			expect(typeof body.data.token).toBe("string");
			expect(typeof body.data.refreshToken).toBe("string");
			expect(body.data.refreshToken).not.toBe("old-token");
			expect(body.data.user).toEqual({ userId: 42, username: "testuser", role: 1 });
			expect(typeof body.meta.timestamp).toBe("number");
			expect(typeof body.meta.requestId).toBe("string");

			const payload = decodeJwtPayload(body.data.token);
			expect(payload.userId).toBe(42);
			expect(payload.role).toBe(1);
			expect(payload.exp).toBeDefined();

			expect(kvStore.get("refresh:old-token")).toBeUndefined();
			expect(kvStore.has(`refresh:${body.data.refreshToken}`)).toBe(true);
		});
	});

	describe("logout", () => {
		it("requires refreshToken in body", async () => {
			const { env } = makeAuthEnv();
			const res = await logout(logoutReq({}), env);
			expect(res.status).toBe(400);
			expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
				"INVALID_REQUEST",
			);
		});

		it("deletes existing refresh token and is idempotent for unknown tokens", async () => {
			const kvStore = new Map([["refresh:my-token", "123"]]);
			const { env } = makeAuthEnv({ kvStore });

			const res1 = await logout(logoutReq({ refreshToken: "my-token" }), env);
			expect(res1.status).toBe(200);
			expect(((await res1.json()) as { data: { loggedOut: boolean } }).data.loggedOut).toBe(true);
			expect(kvStore.get("refresh:my-token")).toBeUndefined();

			const res2 = await logout(logoutReq({ refreshToken: "non-existent" }), env);
			expect(res2.status).toBe(200);
			expect(((await res2.json()) as { data: { loggedOut: boolean } }).data.loggedOut).toBe(true);
		});
	});

	describe("me", () => {
		it("returns current user profile", async () => {
			const { env } = makeAuthEnv({
				firstResult: makeD1UserRow({ id: 42, username: "meuser", role: 1 }),
			});
			const token = await createJwtForRole(1, 42);
			const res = await me(
				new Request("https://example.com/api/v1/auth/me", {
					headers: { Authorization: `Bearer ${token}` },
				}),
				env,
			);
			expect(res.status).toBe(200);
			const body = (await res.json()) as { data: { id: number; username: string; role: number } };
			expect(body.data).toMatchObject({ id: 42, username: "meuser", role: 1 });
		});

		it("requires authentication", async () => {
			const res = await me(new Request("https://example.com/api/v1/auth/me"), makeAuthEnv().env);
			expect(res.status).toBe(401);
		});

		it("returns 404 USER_NOT_FOUND for non-existent user", async () => {
			const token = await createJwtForRole(1, 999);
			const res = await me(
				new Request("https://example.com/api/v1/auth/me", {
					headers: { Authorization: `Bearer ${token}` },
				}),
				makeAuthEnv({ firstResult: null }).env,
			);
			expect(res.status).toBe(404);
			expect(((await res.json()) as { error: { code: string } }).error.code).toBe("USER_NOT_FOUND");
		});
	});
});
