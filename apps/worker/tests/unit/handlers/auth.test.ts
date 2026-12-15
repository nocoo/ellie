import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { login, logout, me, refresh } from "../../../src/handlers/auth";
import type { Env } from "../../../src/lib/env";
import { hashPassword } from "../../../src/lib/password";
import {
	cleanupRefreshTokens,
	hashRefreshToken,
	issueRefreshToken,
	REFRESH_TOKEN_TTL_SECONDS,
} from "../../../src/lib/refresh-token";
import { INIT_SQL } from "../../../src/test-support/init-sql";
import { createJwtForRole, makeD1UserRow } from "../../helpers";

function createSqliteD1(opts?: { beforeInsertRotated?: () => Promise<void> }) {
	const sqlite = new DatabaseSync(":memory:");
	sqlite.exec(INIT_SQL);
	const calls: { sql: string; params: SQLInputValue[] }[] = [];

	function makeStmt(sql: string, params: SQLInputValue[] = []) {
		return {
			bind: (...values: SQLInputValue[]) => makeStmt(sql, values),
			first: async () => {
				calls.push({ sql, params });
				return sqlite.prepare(sql).get(...params) ?? null;
			},
			all: async () => {
				calls.push({ sql, params });
				return { success: true, results: sqlite.prepare(sql).all(...params), meta: {} };
			},
			run: async () => {
				calls.push({ sql, params });
				if (sql.includes("INSERT INTO refresh_tokens") && sql.includes("WHERE EXISTS")) {
					await opts?.beforeInsertRotated?.();
				}
				const r = sqlite.prepare(sql).run(...params);
				return {
					success: true,
					results: [],
					meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) },
				};
			},
		};
	}

	const db = {
		prepare: vi.fn((sql: string) => makeStmt(sql)),
	} as unknown as D1Database;

	return { sqlite, db, calls };
}

function makeSqliteAuthEnv(opts?: {
	kvStore?: Map<string, string>;
	kvGet?: (key: string) => Promise<string | null>;
	beforeInsertRotated?: () => Promise<void>;
}) {
	const { sqlite, db, calls } = createSqliteD1({
		beforeInsertRotated: opts?.beforeInsertRotated,
	});
	const kvStore = opts?.kvStore ?? new Map<string, string>();
	const kvGetSpy = vi.fn(
		opts?.kvGet ?? ((key: string) => Promise.resolve(kvStore.get(key) ?? null)),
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
	return {
		env,
		sqlite,
		calls,
		prepareSpy: db.prepare as ReturnType<typeof vi.fn>,
		kvGetSpy,
		kvPutSpy,
		kvDeleteSpy,
		kvStore,
	};
}

function seedUser(
	sqlite: DatabaseSync,
	user: {
		id: number;
		username: string;
		password_hash?: string;
		password_salt?: string;
		role?: number;
		status?: number;
	},
) {
	sqlite
		.prepare(
			"INSERT INTO users (id, username, email, email_normalized, password_hash, password_salt, role, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
		)
		.run(
			user.id,
			user.username,
			`${user.username}@example.com`,
			`${user.username}@example.com`,
			user.password_hash ?? "",
			user.password_salt ?? "",
			user.role ?? 0,
			user.status ?? 0,
		);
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
			const { env, sqlite } = makeSqliteAuthEnv();
			try {
				const res = await login(loginReq(body), env);
				expect(res.status).toBe(status);
				expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
			} finally {
				sqlite.close();
			}
		});

		it("returns 429 when IP is locked out for 24 hours without hitting DB", async () => {
			const { env, sqlite, prepareSpy, kvGetSpy } = makeSqliteAuthEnv({
				kvGet: (key) => Promise.resolve(key.startsWith("login-lockout-ip:") ? "1" : null),
			});
			try {
				const res = await login(loginReq({ username: "testuser", password: "pass" }), env);
				expect(res.status).toBe(429);
				expect(((await res.json()) as { error: { code: string } }).error.code).toBe("RATE_LIMITED");
				expect(prepareSpy).not.toHaveBeenCalled();
				expect(kvGetSpy).toHaveBeenCalledExactlyOnceWith("login-lockout-ip:127.0.0.1");
			} finally {
				sqlite.close();
			}
		});

		it("returns 429 and triggers 24h IP lockout after 5 failed attempts", async () => {
			const { env, sqlite, prepareSpy, kvGetSpy, kvPutSpy } = makeSqliteAuthEnv({
				kvGet: (key) => Promise.resolve(key.startsWith("login-ip:") ? "5" : null),
			});
			try {
				const res = await login(loginReq({ username: "testuser", password: "wrong" }), env);
				expect(res.status).toBe(429);
				const data = (await res.json()) as {
					error: { code: string; details?: { message: string } };
				};
				expect(data.error.code).toBe("RATE_LIMITED");
				expect(data.error.details?.message).toContain("24 hours");
				expect(prepareSpy).not.toHaveBeenCalled();
				expect(kvGetSpy).toHaveBeenCalledTimes(2);
				const lockoutCalls = kvPutSpy.mock.calls.filter((call) =>
					String(call[0]).startsWith("login-lockout-"),
				);
				expect(lockoutCalls).toHaveLength(1);
			} finally {
				sqlite.close();
			}
		});

		it.each<[string, Parameters<typeof seedUser>[1] | null, string, number, string]>([
			["user not found", null, "wrong", 401, "INVALID_CREDENTIALS"],
			[
				"banned user",
				{ id: 1, username: "u", password_hash: "hash", password_salt: "", role: 0, status: -1 },
				"pass",
				403,
				"USER_BANNED",
			],
			[
				"wrong Discuz password",
				{
					id: 10,
					username: "u",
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
				{ id: 100, username: "u", password_hash: "", password_salt: "", role: 0, status: 0 },
				"any_password",
				401,
				"INVALID_CREDENTIALS",
			],
			[
				"malformed password_hash without dot separator",
				{
					id: 100,
					username: "u",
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
			const { env, sqlite } = makeSqliteAuthEnv();
			try {
				if (user) seedUser(sqlite, user);
				const res = await login(loginReq({ username: "u", password }), env);
				expect(res.status).toBe(status);
				expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
			} finally {
				sqlite.close();
			}
		});

		it("rejects wrong PBKDF2 password and accepts matching PBKDF2 password", async () => {
			const storedHash = await hashPassword("my_secure_pass_123");
			const { env, sqlite } = makeSqliteAuthEnv();
			try {
				seedUser(sqlite, {
					id: 100,
					username: "newuser",
					password_hash: storedHash,
					password_salt: "",
					role: 0,
					status: 0,
				});

				const failRes = await login(
					loginReq({ username: "newuser", password: "totally_wrong_password" }),
					env,
				);
				expect(failRes.status).toBe(401);
				expect(((await failRes.json()) as { error: { code: string } }).error.code).toBe(
					"INVALID_CREDENTIALS",
				);

				const okRes = await login(
					loginReq({ username: "newuser", password: "my_secure_pass_123" }),
					env,
				);
				expect(okRes.status).toBe(200);
				expect(
					((await okRes.json()) as { data: { user: { userId: number } } }).data.user.userId,
				).toBe(100);
			} finally {
				sqlite.close();
			}
		});

		it("logs in with PBKDF2, returns valid JWT/meta/CORS, updates last_login, and stores hashed refresh token in D1 (never KV)", async () => {
			const password = "correct_password";
			const storedHash = await hashPassword(password);
			const { env, sqlite, kvPutSpy } = makeSqliteAuthEnv();
			try {
				seedUser(sqlite, {
					id: 42,
					username: "testuser",
					password_hash: storedHash,
					password_salt: "",
					role: 2,
					status: 0,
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

				expect(kvPutSpy).not.toHaveBeenCalled();

				const expectedHash = await hashRefreshToken(data.data.refreshToken);
				const row = sqlite
					.prepare(
						"SELECT token_hash, family_id, user_id, created_at, expires_at, consumed_at, revoked_at FROM refresh_tokens WHERE token_hash = ?",
					)
					.get(expectedHash) as {
					token_hash: string;
					family_id: string;
					user_id: number;
					created_at: number;
					expires_at: number;
					consumed_at: number | null;
					revoked_at: number | null;
				};
				expect(row).toBeDefined();
				expect(row.token_hash).toBe(expectedHash);
				expect(row.token_hash).not.toBe(data.data.refreshToken);
				expect(row.user_id).toBe(42);
				expect(row.expires_at - row.created_at).toBe(REFRESH_TOKEN_TTL_SECONDS);
				expect(row.consumed_at).toBeNull();
				expect(row.revoked_at).toBeNull();
			} finally {
				sqlite.close();
			}
		});

		it("logs in with Discuz MD5 password and triggers silent password upgrade", async () => {
			const { MD5 } = await import("crypto-js");
			const finalHash = MD5(`${MD5("password123").toString()}abcdef`).toString();
			const { env, sqlite, kvPutSpy } = makeSqliteAuthEnv();
			try {
				seedUser(sqlite, {
					id: 10,
					username: "olduser",
					password_hash: finalHash,
					password_salt: "abcdef",
					role: 1,
					status: 0,
				});

				const res = await login(loginReq({ username: "olduser", password: "password123" }), env);
				expect(res.status).toBe(200);
				const data = (await res.json()) as {
					data: { token: string; user: { userId: number; role: number } };
				};
				expect(data.data.token).toBeDefined();
				expect(data.data.user.userId).toBe(10);
				expect(data.data.user.role).toBe(1);
				expect(kvPutSpy).not.toHaveBeenCalled();

				const upgraded = sqlite.prepare("SELECT password_salt FROM users WHERE id = 10").get() as {
					password_salt: string;
				};
				expect(upgraded.password_salt).toBe("");
			} finally {
				sqlite.close();
			}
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
			const { env, sqlite } = makeSqliteAuthEnv();
			try {
				seedUser(sqlite, { id: 1, username: "test", role: 0, status: 0 });
				const res = await refresh(refreshReq(body), env);
				expect(res.status).toBe(status);
				const data = (await res.json()) as {
					error: { code: string; details?: { message: string } };
				};
				expect(data.error.code).toBe(code);
				if (message) expect(data.error.details?.message).toBe(message);
			} finally {
				sqlite.close();
			}
		});

		it.each<[string, boolean, number, number, string]>([
			["deleted user", false, 0, 401, "INVALID_REFRESH_TOKEN"],
			["banned user", true, -1, 403, "USER_BANNED"],
		])(
			"rejects %s and revokes token family",
			async (_name, createUser, userStatus, status, code) => {
				const { env, sqlite } = makeSqliteAuthEnv();
				try {
					if (createUser) {
						seedUser(sqlite, { id: 123, username: "banned", role: 0, status: userStatus });
					}
					const issued = await issueRefreshToken(env, 123);
					const res = await refresh(refreshReq({ refreshToken: issued.token }), env);
					expect(res.status).toBe(status);
					expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);

					const row = sqlite
						.prepare("SELECT consumed_at, revoked_at FROM refresh_tokens WHERE token_hash = ?")
						.get(issued.tokenHash) as { consumed_at: number | null; revoked_at: number | null };
					expect(row.consumed_at).not.toBeNull();
					expect(row.revoked_at).not.toBeNull();
				} finally {
					sqlite.close();
				}
			},
		);

		it("rejects expired refresh token", async () => {
			const { env, sqlite } = makeSqliteAuthEnv();
			try {
				seedUser(sqlite, { id: 42, username: "testuser", role: 0, status: 0 });
				const past = Math.floor(Date.now() / 1000) - REFRESH_TOKEN_TTL_SECONDS - 10;
				const issued = await issueRefreshToken(env, 42, past);
				const res = await refresh(refreshReq({ refreshToken: issued.token }), env);
				expect(res.status).toBe(401);
				expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
					"INVALID_REFRESH_TOKEN",
				);
			} finally {
				sqlite.close();
			}
		});

		it("issues valid JWT, atomically rotates refresh token in the same family, and includes meta + CORS headers", async () => {
			const { env, sqlite } = makeSqliteAuthEnv();
			try {
				seedUser(sqlite, { id: 42, username: "testuser", role: 1, status: 0 });
				const issued = await issueRefreshToken(env, 42);

				const res = await refresh(refreshReq({ refreshToken: issued.token }), env);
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
				expect(body.data.refreshToken).not.toBe(issued.token);
				expect(body.data.user).toEqual({ userId: 42, username: "testuser", role: 1 });
				expect(typeof body.meta.timestamp).toBe("number");
				expect(typeof body.meta.requestId).toBe("string");

				const payload = decodeJwtPayload(body.data.token);
				expect(payload.userId).toBe(42);
				expect(payload.role).toBe(1);
				expect(payload.exp).toBeDefined();

				const newHash = await hashRefreshToken(body.data.refreshToken);
				const rows = sqlite
					.prepare(
						"SELECT token_hash, family_id, consumed_at, revoked_at FROM refresh_tokens WHERE family_id = ? ORDER BY created_at",
					)
					.all(issued.familyId) as {
					token_hash: string;
					family_id: string;
					consumed_at: number | null;
					revoked_at: number | null;
				}[];
				expect(rows).toHaveLength(2);
				const oldRow = rows.find((r) => r.token_hash === issued.tokenHash);
				const newRow = rows.find((r) => r.token_hash === newHash);
				expect(oldRow?.consumed_at).not.toBeNull();
				expect(oldRow?.revoked_at).toBeNull();
				expect(newRow?.consumed_at).toBeNull();
				expect(newRow?.revoked_at).toBeNull();
			} finally {
				sqlite.close();
			}
		});

		it("revokes the entire token family on replay of a consumed refresh token", async () => {
			const { env, sqlite } = makeSqliteAuthEnv();
			try {
				seedUser(sqlite, { id: 42, username: "testuser", role: 0, status: 0 });
				const t1 = await issueRefreshToken(env, 42);

				const r1 = await refresh(refreshReq({ refreshToken: t1.token }), env);
				expect(r1.status).toBe(200);
				const t2 = ((await r1.json()) as { data: { refreshToken: string } }).data.refreshToken;

				const replay = await refresh(refreshReq({ refreshToken: t1.token }), env);
				expect(replay.status).toBe(401);
				expect(((await replay.json()) as { error: { code: string } }).error.code).toBe(
					"INVALID_REFRESH_TOKEN",
				);

				const afterRevoke = await refresh(refreshReq({ refreshToken: t2 }), env);
				expect(afterRevoke.status).toBe(401);
				expect(((await afterRevoke.json()) as { error: { code: string } }).error.code).toBe(
					"INVALID_REFRESH_TOKEN",
				);

				const unrevoked = sqlite
					.prepare(
						"SELECT COUNT(*) AS n FROM refresh_tokens WHERE family_id = ? AND revoked_at IS NULL",
					)
					.get(t1.familyId) as { n: number };
				expect(unrevoked.n).toBe(0);
			} finally {
				sqlite.close();
			}
		});

		it("prevents concurrent refresh replay from issuing multiple active sessions and revokes the family", async () => {
			const { env, sqlite } = makeSqliteAuthEnv();
			try {
				seedUser(sqlite, { id: 42, username: "testuser", role: 0, status: 0 });
				const t1 = await issueRefreshToken(env, 42);

				const responses = await Promise.all(
					Array.from({ length: 5 }, () => refresh(refreshReq({ refreshToken: t1.token }), env)),
				);

				const okResponses = responses.filter((r) => r.status === 200);
				const rejectedResponses = responses.filter((r) => r.status === 401);
				expect(okResponses.length).toBeLessThanOrEqual(1);
				expect(okResponses.length + rejectedResponses.length).toBe(5);

				// Even if one initial call returned 200 before the concurrent replay ran,
				// the replay must have revoked the entire family so any issued token is unusable.
				for (const ok of okResponses) {
					const body = (await ok.json()) as { data: { refreshToken: string } };
					const followUp = await refresh(refreshReq({ refreshToken: body.data.refreshToken }), env);
					expect(followUp.status).toBe(401);
				}

				const activeCount = sqlite
					.prepare(
						"SELECT COUNT(*) AS n FROM refresh_tokens WHERE family_id = ? AND consumed_at IS NULL AND revoked_at IS NULL",
					)
					.get(t1.familyId) as { n: number };
				expect(activeCount.n).toBe(0);
			} finally {
				sqlite.close();
			}
		});

		it("blocks rotated token issuance if a concurrent replay revokes the family mid-flight", async () => {
			let replayTriggered = false;
			let issuedToken = "";
			const holder: { env?: Env } = {};
			const { env, sqlite } = makeSqliteAuthEnv({
				beforeInsertRotated: async () => {
					if (replayTriggered) return;
					replayTriggered = true;
					const replayRes = await refresh(
						refreshReq({ refreshToken: issuedToken }),
						holder.env as Env,
					);
					expect(replayRes.status).toBe(401);
				},
			});
			holder.env = env;
			try {
				seedUser(sqlite, { id: 42, username: "testuser", role: 0, status: 0 });
				const t1 = await issueRefreshToken(env, 42);
				issuedToken = t1.token;

				const firstRes = await refresh(refreshReq({ refreshToken: t1.token }), env);
				expect(firstRes.status).toBe(401);
				expect(((await firstRes.json()) as { error: { code: string } }).error.code).toBe(
					"INVALID_REFRESH_TOKEN",
				);

				const activeCount = sqlite
					.prepare(
						"SELECT COUNT(*) AS n FROM refresh_tokens WHERE family_id = ? AND revoked_at IS NULL",
					)
					.get(t1.familyId) as { n: number };
				expect(activeCount.n).toBe(0);
			} finally {
				sqlite.close();
			}
		});

		it("cleanupRefreshTokens removes expired rows while retaining active rows", async () => {
			const { env, sqlite } = makeSqliteAuthEnv();
			try {
				const now = Math.floor(Date.now() / 1000);
				await issueRefreshToken(env, 1, now - REFRESH_TOKEN_TTL_SECONDS - 60);
				const active = await issueRefreshToken(env, 2, now);

				const deleted = await cleanupRefreshTokens(env, now);
				expect(deleted).toBe(1);

				const remaining = sqlite.prepare("SELECT token_hash FROM refresh_tokens").all() as {
					token_hash: string;
				}[];
				expect(remaining).toEqual([{ token_hash: active.tokenHash }]);
			} finally {
				sqlite.close();
			}
		});
	});

	describe("logout", () => {
		it("requires refreshToken in body", async () => {
			const { env, sqlite } = makeSqliteAuthEnv();
			try {
				const res = await logout(logoutReq({}), env);
				expect(res.status).toBe(400);
				expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
					"INVALID_REQUEST",
				);
			} finally {
				sqlite.close();
			}
		});

		it("revokes existing refresh token family and is idempotent for unknown tokens", async () => {
			const { env, sqlite } = makeSqliteAuthEnv();
			try {
				seedUser(sqlite, { id: 123, username: "alice", role: 0, status: 0 });
				const issued = await issueRefreshToken(env, 123);

				const res1 = await logout(logoutReq({ refreshToken: issued.token }), env);
				expect(res1.status).toBe(200);
				expect(((await res1.json()) as { data: { loggedOut: boolean } }).data.loggedOut).toBe(true);

				const refreshAfterLogout = await refresh(refreshReq({ refreshToken: issued.token }), env);
				expect(refreshAfterLogout.status).toBe(401);

				const res2 = await logout(logoutReq({ refreshToken: "non-existent" }), env);
				expect(res2.status).toBe(200);
				expect(((await res2.json()) as { data: { loggedOut: boolean } }).data.loggedOut).toBe(true);
			} finally {
				sqlite.close();
			}
		});
	});

	describe("me", () => {
		it("returns current user profile", async () => {
			const { env, sqlite } = makeSqliteAuthEnv();
			try {
				const row = makeD1UserRow({ id: 42, username: "meuser", role: 1 });
				seedUser(sqlite, { id: row.id, username: row.username, role: row.role, status: 0 });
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
			} finally {
				sqlite.close();
			}
		});

		it("requires authentication", async () => {
			const { env, sqlite } = makeSqliteAuthEnv();
			try {
				const res = await me(new Request("https://example.com/api/v1/auth/me"), env);
				expect(res.status).toBe(401);
			} finally {
				sqlite.close();
			}
		});

		it("returns 404 USER_NOT_FOUND for non-existent user", async () => {
			const { env, sqlite } = makeSqliteAuthEnv();
			try {
				const token = await createJwtForRole(1, 999);
				const res = await me(
					new Request("https://example.com/api/v1/auth/me", {
						headers: { Authorization: `Bearer ${token}` },
					}),
					env,
				);
				expect(res.status).toBe(404);
				expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
					"USER_NOT_FOUND",
				);
			} finally {
				sqlite.close();
			}
		});
	});
});
