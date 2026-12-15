import { describe, expect, it, vi } from "vitest";
import { checkUsername, register } from "../../../src/handlers/auth";
import { createMockDb, makeEnv, TEST_CAP_TOKEN } from "../../helpers";

const REQUIRED_PROFILE = { graduateSchool: "校内人士", campus: "四平路校区" };

type PutCall = { key: string; value: string; opts?: unknown };

function makeKV(overrides?: { get?: Record<string, string | null>; putCalls?: PutCall[] }) {
	const putCalls = overrides?.putCalls ?? [];
	const kv = {
		get: vi.fn(async (key: string) => overrides?.get?.[key] ?? null),
		put: vi.fn(async (key: string, value: string, opts?: unknown) => {
			putCalls.push({ key, value, opts });
		}),
		delete: vi.fn(async () => {}),
	} as unknown as KVNamespace;
	return { kv, putCalls };
}

function makeRegEnv(
	opts: {
		setting?: string | null;
		censorWords?: unknown[];
		existingUser?: unknown;
		insertId?: number;
		kvGet?: Record<string, string | null>;
	} = {},
) {
	const firstResults: Record<string, unknown> = {};
	if (opts.setting !== null) {
		firstResults["SELECT value FROM settings"] = { value: opts.setting ?? "true" };
	}
	if (opts.existingUser !== undefined) {
		firstResults["SELECT id FROM users"] = opts.existingUser;
	}
	const { db, calls } = createMockDb({
		allResults: { "SELECT id, find": opts.censorWords ?? [] },
		firstResults,
		runResults: {
			"INSERT INTO users": {
				success: true,
				meta: { last_row_id: opts.insertId ?? 999, changes: 1 },
			},
		},
	});
	const { kv, putCalls } = makeKV({ get: opts.kvGet });
	return { env: makeEnv({ DB: db, KV: kv }), db, calls, putCalls };
}

function makeThrowingDb(insertErr: string) {
	return {
		prepare: vi.fn((sql: string) => {
			const run = vi.fn(async () => {
				if (sql.includes("INSERT")) throw new Error(insertErr);
				return { success: true, meta: { last_row_id: 1, changes: 1 } };
			});
			const first = vi.fn(async () => (sql.includes("settings") ? { value: "true" } : null));
			const all = vi.fn(async () => ({ results: [] }));
			return { bind: vi.fn(() => ({ first, all, run })), first, all, run };
		}),
	} as unknown as D1Database;
}

function regReq(body: Record<string, unknown>) {
	return new Request("https://example.com/api/v1/auth/register", {
		method: "POST",
		body: JSON.stringify({ capToken: TEST_CAP_TOKEN, ...body }),
		headers: { "Content-Type": "application/json", "CF-Connecting-IP": "1.2.3.4" },
	});
}

function validBody(overrides: Record<string, unknown> = {}) {
	return {
		username: "validuser",
		password: "123456",
		email: "test@example.com",
		profile: REQUIRED_PROFILE,
		...overrides,
	};
}

function checkReq(username: string, ip: string | null = "127.0.0.1") {
	const headers: Record<string, string> = ip ? { "CF-Connecting-IP": ip } : {};
	return new Request(
		`https://example.com/api/v1/auth/check-username?username=${encodeURIComponent(username)}`,
		{ method: "GET", headers },
	);
}

describe("register", () => {
	it.each<[string, Record<string, unknown>, number, string]>([
		["empty username", { username: "", password: "123456" }, 400, "INVALID_USERNAME"],
		["username < 2 chars", { username: "a", password: "123456" }, 400, "INVALID_USERNAME"],
		[
			"username > 15 chars",
			{ username: "a".repeat(16), password: "123456" },
			400,
			"INVALID_USERNAME",
		],
		[
			"username with special chars",
			{ username: "user@name!", password: "123456" },
			400,
			"INVALID_USERNAME",
		],
		[
			"username with spaces",
			{ username: "user name", password: "123456" },
			400,
			"INVALID_USERNAME",
		],
		["empty password", { username: "validuser", password: "" }, 400, "INVALID_PASSWORD"],
		["password < 6 chars", { username: "validuser", password: "12345" }, 400, "INVALID_PASSWORD"],
		[
			"invalid email format",
			{ username: "validuser", password: "123456", email: "not-an-email" },
			400,
			"INVALID_EMAIL",
		],
		["empty email", { username: "validuser", password: "123456", email: "" }, 400, "INVALID_EMAIL"],
		["missing email", { username: "validuser", password: "123456" }, 400, "INVALID_EMAIL"],
		["missing cap token", validBody({ capToken: "" }), 400, "CAPTCHA_REQUIRED"],
		["forged cap token", validBody({ capToken: "forged" }), 403, "CAPTCHA_INVALID"],
	])("rejects %s", async (_name, body, status, code) => {
		const { env } = makeRegEnv();
		const res = await register(regReq(body), env);
		expect(res.status).toBe(status);
		expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
	});

	it("accepts Chinese + English + digits + underscore username", async () => {
		const { env } = makeRegEnv({ existingUser: { id: 999 } });
		const res = await register(regReq(validBody({ username: "测试user_123" })), env);
		expect(res.status).toBe(201);
	});

	it("rejects username matching banned censor word", async () => {
		const { env } = makeRegEnv({
			censorWords: [{ id: 1, find: "badword", replacement: "**", action: "ban" }],
		});
		const res = await register(regReq(validBody({ username: "badword" })), env);
		expect(res.status).toBe(400);
		expect(((await res.json()) as { error: { code: string } }).error.code).toBe("USERNAME_BANNED");
	});

	it.each<[string, string, number, string?]>([
		["under IP limit (count=2)", "2", 201],
		["at IP limit (count=3)", "3", 429, "RATE_LIMITED"],
	])("IP rate limiting: %s", async (_name, count, status, code) => {
		const { env } = makeRegEnv({ kvGet: { "reg-ip:1.2.3.4": count }, existingUser: { id: 999 } });
		const res = await register(regReq(validBody()), env);
		expect(res.status).toBe(status);
		if (code) expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
	});

	it("creates user, returns JWT + refreshToken, persists refresh token in D1, and stores rate-limit in KV", async () => {
		const { env, calls, putCalls } = makeRegEnv({ insertId: 42 });
		const res = await register(
			regReq(validBody({ username: "newuser", password: "mypassword", email: "new@example.com" })),
			env,
		);
		expect(res.status).toBe(201);
		const body = (await res.json()) as {
			data: {
				token: string;
				refreshToken: string;
				user: { userId: number; username: string; role: number };
			};
		};
		expect(body.data.token).toBeDefined();
		expect(body.data.refreshToken).toBeDefined();
		expect(body.data.user).toEqual({ userId: 42, username: "newuser", role: 0 });
		expect(putCalls.find((c) => c.key.startsWith("refresh:"))).toBeUndefined();
		const tokenInsert = calls.find((c) => c.sql.includes("INSERT INTO refresh_tokens"));
		expect(tokenInsert).toBeDefined();
		expect(tokenInsert?.params[2]).toBe(42);
		expect(putCalls.find((c) => c.key === "reg-ip:1.2.3.4")?.value).toBe("1");
	});

	it.each<[string, string | null, number, string?]>([
		["disabled (false)", "false", 403, "REGISTRATION_DISABLED"],
		["enabled (true)", "true", 201],
		["unset (defaults to enabled)", null, 201],
	])("registration setting: %s", async (_name, setting, status, code) => {
		const { env } = makeRegEnv({ setting, existingUser: { id: 999 } });
		const res = await register(regReq(validBody()), env);
		expect(res.status).toBe(status);
		if (code) expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
	});

	it.each<[string, string, string]>([
		["username UNIQUE violation", "UNIQUE constraint failed: users.username", "USERNAME_TAKEN"],
		[
			"email_normalized UNIQUE violation",
			"UNIQUE constraint failed: users.email_normalized",
			"EMAIL_ALREADY_IN_USE",
		],
	])("returns 409 on %s", async (_name, errMsg, code) => {
		const env = makeEnv({ DB: makeThrowingDb(errMsg), KV: makeKV().kv });
		const res = await register(regReq(validBody()), env);
		expect(res.status).toBe(409);
		expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
	});

	it("binds lowercase email_normalized alongside original display email on INSERT", async () => {
		const { env, calls } = makeRegEnv({ insertId: 99 });
		const res = await register(
			regReq(validBody({ username: "casetest", email: "Test@Example.COM" })),
			env,
		);
		expect(res.status).toBe(201);
		const insert = calls.find((c) => c.sql.includes("INSERT INTO users"));
		expect(insert?.sql).toContain("email_normalized");
		expect(insert?.params).toContain("test@example.com");
		expect(insert?.params).toContain("Test@Example.COM");
	});

	it("persists optional profile fields and strips email/avatar from profile", async () => {
		const full = makeRegEnv({ insertId: 50 });
		const resFull = await register(
			regReq(
				validBody({
					username: "newuser",
					profile: { gender: 1, campus: "四平路校区", graduateSchool: "校内人士", bio: "Hello!" },
				}),
			),
			full.env,
		);
		expect(resFull.status).toBe(201);
		const fullSql = full.calls.find((c) => c.sql.includes("INSERT INTO users"))?.sql ?? "";
		expect(fullSql).toContain("gender");
		expect(fullSql).toContain("campus");
		expect(fullSql).toContain("bio");

		const campus = makeRegEnv({ insertId: 60 });
		const resCampus = await register(
			regReq(
				validBody({
					username: "campususer",
					profile: { campus: "嘉定校区", graduateSchool: "已毕业校友" },
				}),
			),
			campus.env,
		);
		expect(resCampus.status).toBe(201);
		expect(campus.calls.find((c) => c.sql.includes("INSERT INTO users"))?.sql).toContain("campus");

		const stripped = makeRegEnv({ insertId: 80 });
		const resStrip = await register(
			regReq(
				validBody({
					username: "stripuser",
					email: "strip@example.com",
					profile: { email: "override@example.com", gender: 2, ...REQUIRED_PROFILE },
				}),
			),
			stripped.env,
		);
		expect(resStrip.status).toBe(201);
		const stripSql = stripped.calls.find((c) => c.sql.includes("INSERT INTO users"))?.sql ?? "";
		expect(stripSql).toContain("gender");
		expect(stripSql.match(/\bemail\b/g)?.length).toBe(1);
		expect(stripSql).toContain("email_normalized");
	});

	it.each<[string, Record<string, unknown> | undefined, string?]>([
		["missing profile", undefined],
		["invalid gender", { gender: 5 }],
		["invalid birthYear", { birthYear: 3000 }],
		["bio > 500 chars", { bio: "x".repeat(501) }],
		["missing graduateSchool", { campus: "四平路校区" }, "Identity type"],
		["missing campus", { graduateSchool: "校内人士" }, "Campus"],
		[
			"incomplete birthday (year only)",
			{ ...REQUIRED_PROFILE, birthYear: 1990 },
			"Incomplete birthday",
		],
		["birthYear before 1900", { ...REQUIRED_PROFILE, birthYear: 1800, birthMonth: 1, birthDay: 1 }],
		["birthMonth 0", { ...REQUIRED_PROFILE, birthYear: 1990, birthMonth: 0, birthDay: 1 }],
		["Feb 30", { ...REQUIRED_PROFILE, birthYear: 1990, birthMonth: 2, birthDay: 30 }],
		["non-numeric QQ", { ...REQUIRED_PROFILE, qq: "abc123" }, "QQ"],
		["invalid site URL", { ...REQUIRED_PROFILE, site: "not-a-url" }, "site"],
		["ftp site URL", { ...REQUIRED_PROFILE, site: "ftp://files.example.com" }],
	])("rejects profile: %s → INVALID_BODY 400", async (_name, profile, msgSubstring) => {
		const { env } = makeRegEnv();
		const payload: Record<string, unknown> = {
			username: "validuser",
			password: "123456",
			email: "test@example.com",
		};
		if (profile !== undefined) payload.profile = profile;
		const res = await register(regReq(payload), env);
		expect(res.status).toBe(400);
		const body = (await res.json()) as { error: { code: string; details?: { message: string } } };
		expect(body.error.code).toBe("INVALID_BODY");
		if (msgSubstring) expect(body.error.details?.message).toContain(msgSubstring);
	});
});

describe("checkUsername", () => {
	it.each<[string, string, { censorWords?: unknown[]; taken?: boolean }, boolean, string?]>([
		["empty username", "", {}, false, "invalid"],
		["too short", "a", {}, false, "invalid"],
		[
			"censored username",
			"badname",
			{ censorWords: [{ id: 1, find: "badname", replacement: "**", action: "ban" }] },
			false,
			"banned",
		],
		["taken username", "takenuser", { taken: true }, false, "taken"],
		["available username", "newuser", {}, true],
	])("returns available=%s for %s", async (_name, username, opts, available, reason) => {
		const { db } = createMockDb({
			allResults: { "SELECT id, find": opts.censorWords ?? [] },
			firstResults: opts.taken ? { "SELECT 1 FROM users": { 1: 1 } } : {},
		});
		const res = await checkUsername(checkReq(username), makeEnv({ DB: db, KV: makeKV().kv }));
		const body = (await res.json()) as { data: { available: boolean; reason?: string } };
		expect(body.data.available).toBe(available);
		if (reason) expect(body.data.reason).toBe(reason);
	});
});

describe("checkUsername rate limit", () => {
	it.each<[string, Record<string, string>, string]>([
		["initial request (0→1)", {}, "1"],
		["at count=29 (29→30)", { "chk-usr-ip:10.0.0.1": "29" }, "30"],
	])("allows %s and updates KV counter", async (_name, kvGet, expectedVal) => {
		const { db } = createMockDb({ allResults: { "SELECT id, find": [] } });
		const { kv, putCalls } = makeKV({ get: kvGet });
		const res = await checkUsername(checkReq("newuser", "10.0.0.1"), makeEnv({ DB: db, KV: kv }));
		expect(res.status).not.toBe(429);
		const put = putCalls.find((c) => c.key === "chk-usr-ip:10.0.0.1");
		expect(put?.value).toBe(expectedVal);
		expect(put?.opts).toEqual({ expirationTtl: 60 });
	});

	it.each<[string, string]>([
		["count=30", "30"],
		["count=99", "99"],
	])("rejects %s with 429 RATE_LIMITED without incrementing KV", async (_name, count) => {
		const { db } = createMockDb({ allResults: { "SELECT id, find": [] } });
		const { kv, putCalls } = makeKV({ get: { "chk-usr-ip:10.0.0.1": count } });
		const res = await checkUsername(checkReq("newuser", "10.0.0.1"), makeEnv({ DB: db, KV: kv }));
		expect(res.status).toBe(429);
		expect(((await res.json()) as { error: { code: string } }).error.code).toBe("RATE_LIMITED");
		expect(putCalls.find((c) => c.key === "chk-usr-ip:10.0.0.1")).toBeUndefined();
	});

	it("counts independently per IP", async () => {
		const { db } = createMockDb({ allResults: { "SELECT id, find": [] } });
		const { kv } = makeKV({ get: { "chk-usr-ip:10.0.0.1": "30", "chk-usr-ip:10.0.0.2": "5" } });
		const env = makeEnv({ DB: db, KV: kv });
		expect((await checkUsername(checkReq("newuser", "10.0.0.1"), env)).status).toBe(429);
		expect((await checkUsername(checkReq("newuser", "10.0.0.2"), env)).status).not.toBe(429);
	});

	it("returns 400 INVALID_REQUEST when CF-Connecting-IP header is missing", async () => {
		const { db } = createMockDb({ allResults: { "SELECT id, find": [] } });
		const res = await checkUsername(
			checkReq("newuser", null),
			makeEnv({ DB: db, KV: makeKV().kv }),
		);
		expect(res.status).toBe(400);
		const body = (await res.json()) as { error: { code: string; details?: { message?: string } } };
		expect(body.error.code).toBe("INVALID_REQUEST");
		expect(body.error.details?.message).toBe("Missing client IP");
	});

	it("does not consume rate limit quota for empty username param", async () => {
		const { kv, putCalls } = makeKV();
		const res = await checkUsername(checkReq("", "10.0.0.1"), makeEnv({ KV: kv }));
		expect(res.status).not.toBe(429);
		expect(putCalls.find((c) => c.key.startsWith("chk-usr-ip:"))).toBeUndefined();
	});
});
