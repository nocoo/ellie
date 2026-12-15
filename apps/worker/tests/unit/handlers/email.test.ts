import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

interface DoveInput {
	to: string;
	template: string;
	idempotencyKey: string;
	variables: Record<string, string>;
}

const { doveCalls, lastDoveInput } = vi.hoisted(() => ({
	doveCalls: new WeakMap<object, number>(),
	lastDoveInput: new WeakMap<object, DoveInput>(),
}));

vi.mock("../../../src/lib/dove", () => ({
	sendDoveEmail: async (env: { DOVE_PROJECT_ID?: string }, input: DoveInput) => {
		doveCalls.set(env, (doveCalls.get(env) ?? 0) + 1);
		lastDoveInput.set(env, input);
		return env.DOVE_PROJECT_ID === "fail"
			? { ok: false, code: "recipient_not_found", status: 404 }
			: { ok: true };
	},
}));

import { correctPendingEmail, requestCode, verifyCode } from "../../../src/handlers/email";
import {
	CODE_TTL_SECONDS,
	cleanupEmailVerificationState,
	computeCodeHmac,
	MAX_ATTEMPTS,
} from "../../../src/lib/email-verify";
import type { Env } from "../../../src/lib/env";
import { createJwt } from "../../../src/lib/jwt";
import { INIT_SQL } from "../../../src/test-support/init-sql";
import { createMockKV, TEST_CAP_SECRET, TEST_CAP_TOKEN } from "../../helpers";

const HMAC_KEY = "test-hmac-key-do-not-use-in-prod";
const JWT_SECRET = "test-jwt-secret-for-hs256";
const EMAIL = "user@example.com";
const UNIQUE_ERR = new Error("D1_ERROR: UNIQUE constraint failed: users.email_normalized");

interface EmailCodeRow {
	user_id: number;
	code_hmac: string;
	pending_email: string;
	pending_email_normalized: string;
	attempts: number;
	expires_at: number;
	last_sent_at: number;
	locked_at: number | null;
	consumed_at: number | null;
}

type EnvOpts = {
	verifiedAt?: number;
	changedAt?: number;
	emailNormalized?: string;
	missingUser?: boolean;
	otherEmailOwner?: string;
	updateThrows?: Error;
	updateChanges?: number;
	freshAfterRace?: { email_verified_at: number; email_changed_at: number };
	capTokens?: string[];
	seedCode?: {
		emailDisplay?: string;
		emailNorm?: string;
		code?: string;
		attempts?: number;
		exp?: number;
		lastSentAt?: number;
		lockedAt?: number | null;
		consumedAt?: number | null;
	};
	seedLockExpiresAt?: number;
};

async function makeEmailEnv(opts: EnvOpts = {}) {
	const sqlite = new DatabaseSync(":memory:");
	sqlite.exec(INIT_SQL);
	const calls: { sql: string; params: SQLInputValue[] }[] = [];

	const capExpires = Date.now() + 1_200_000;
	for (const token of opts.capTokens ?? [TEST_CAP_TOKEN]) {
		sqlite
			.prepare("INSERT INTO cap_tokens (token, expires_at) VALUES (?, ?)")
			.run(token, capExpires);
	}

	if (!opts.missingUser) {
		sqlite
			.prepare(
				"INSERT INTO users (id, username, email, email_normalized, role, status, email_verified_at, email_changed_at) VALUES (?, ?, ?, ?, 0, 0, ?, ?)",
			)
			.run(
				7,
				"alice",
				opts.emailNormalized ?? "",
				opts.emailNormalized ?? "",
				opts.verifiedAt ?? 0,
				opts.changedAt ?? 0,
			);
	}

	if (opts.otherEmailOwner) {
		const norm = opts.otherEmailOwner.trim().toLowerCase();
		sqlite
			.prepare(
				"INSERT INTO users (id, username, email, email_normalized, role, status, email_verified_at) VALUES (?, ?, ?, ?, 0, 0, 1700000000)",
			)
			.run(999, "other", opts.otherEmailOwner, norm);
	}

	if (opts.seedCode) {
		const now = Math.floor(Date.now() / 1000);
		const emailNorm = opts.seedCode.emailNorm ?? EMAIL;
		const code = opts.seedCode.code ?? "123456";
		const hmac = await computeCodeHmac(HMAC_KEY, 7, emailNorm, code);
		sqlite
			.prepare(
				`INSERT INTO email_verification_codes (
				   user_id, code_hmac, pending_email, pending_email_normalized,
				   attempts, expires_at, last_sent_at, locked_at, consumed_at
				 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			)
			.run(
				7,
				hmac,
				opts.seedCode.emailDisplay ?? emailNorm,
				emailNorm,
				opts.seedCode.attempts ?? 0,
				opts.seedCode.exp ?? now + 600,
				opts.seedCode.lastSentAt ?? now - 30,
				opts.seedCode.lockedAt ?? null,
				opts.seedCode.consumedAt ?? null,
			);
	}

	if (opts.seedLockExpiresAt !== undefined) {
		sqlite
			.prepare("INSERT INTO email_verification_send_locks (user_id, expires_at) VALUES (?, ?)")
			.run(7, opts.seedLockExpiresAt);
	}

	function makeStmt(sql: string, params: SQLInputValue[] = []) {
		return {
			__sql: sql,
			__params: params,
			bind: (...values: SQLInputValue[]) => makeStmt(sql, values),
			first: async () => {
				calls.push({ sql, params });
				if (
					opts.freshAfterRace &&
					sql.startsWith("SELECT email_verified_at, email_changed_at FROM users")
				) {
					return opts.freshAfterRace;
				}
				return sqlite.prepare(sql).get(...params) ?? null;
			},
			all: async () => {
				calls.push({ sql, params });
				return { success: true, results: sqlite.prepare(sql).all(...params), meta: {} };
			},
			run: async () => {
				calls.push({ sql, params });
				if (sql.startsWith("UPDATE users SET email")) {
					if (opts.updateThrows) throw opts.updateThrows;
					if (opts.updateChanges !== undefined) {
						return {
							success: true,
							results: [],
							meta: { changes: opts.updateChanges, last_row_id: 0 },
						};
					}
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
		batch: vi.fn(async (stmts: ReturnType<typeof makeStmt>[]) => {
			const results = [];
			for (const stmt of stmts) results.push(await stmt.run());
			return results;
		}),
	} as unknown as D1Database;

	const kv = createMockKV();
	const env: Env = {
		API_KEY: "k",
		ADMIN_API_KEY: "k",
		DB: db,
		ENVIRONMENT: "test",
		JWT_SECRET,
		KV: kv,
		R2: {} as R2Bucket,
		EMAIL_VERIFY_HMAC_KEY: HMAC_KEY,
		CAP_SECRET: TEST_CAP_SECRET,
		DOVE_BASE_URL: "https://dove.example.com",
		DOVE_PROJECT_ID: "ellie",
		DOVE_WEBHOOK_TOKEN: "tok",
	};

	const readCodeRow = () =>
		(sqlite.prepare("SELECT * FROM email_verification_codes WHERE user_id = 7").get() as
			| EmailCodeRow
			| undefined) ?? null;
	const readLockRow = () =>
		(sqlite.prepare("SELECT * FROM email_verification_send_locks WHERE user_id = 7").get() as
			| { user_id: number; expires_at: number }
			| undefined) ?? null;

	return { env, kv, sqlite, calls, readCodeRow, readLockRow };
}

async function makeReq(body?: unknown, opts?: { rawBody?: string; noAuth?: boolean }) {
	const headers: Record<string, string> = { "Content-Type": "application/json" };
	if (!opts?.noAuth) {
		const token = await createJwt(
			{ userId: 7, role: 0, exp: Math.floor(Date.now() / 1000) + 3600 },
			JWT_SECRET,
		);
		headers.Authorization = `Bearer ${token}`;
	}
	const payload =
		opts?.rawBody ??
		(body !== undefined
			? JSON.stringify(
					body && typeof body === "object" && !Array.isArray(body)
						? { capToken: TEST_CAP_TOKEN, ...(body as Record<string, unknown>) }
						: body,
				)
			: undefined);
	return new Request("https://example.com/x", { method: "POST", headers, body: payload });
}

function stubDove(env: Env, projectId: "ellie" | "fail" = "ellie") {
	env.DOVE_PROJECT_ID = projectId;
	return {
		get calls() {
			return doveCalls.get(env) ?? 0;
		},
		get lastInput() {
			return lastDoveInput.get(env);
		},
	};
}

const originalFetch = globalThis.fetch;
beforeEach(() => {
	globalThis.fetch = (() => {
		throw new Error("fetch should be mocked via dove module");
	}) as unknown as typeof fetch;
});
afterAll(() => {
	globalThis.fetch = originalFetch;
});

describe("email handlers — auth & JSON parsing", () => {
	it.each<[string, (req: Request, env: Env) => Promise<Response>, Record<string, unknown>]>([
		["requestCode", requestCode, { email: EMAIL }],
		["verifyCode", verifyCode, { email: EMAIL, code: "123456" }],
		["correctPendingEmail", correctPendingEmail, { email: "new@example.com" }],
	])("%s rejects missing JWT (401) and malformed JSON (400 INVALID_BODY)", async (_n, fn, body) => {
		const { env, sqlite } = await makeEmailEnv();
		try {
			expect((await fn(await makeReq(body, { noAuth: true }), env)).status).toBe(401);
			const bad = await fn(await makeReq(undefined, { rawBody: "not json" }), env);
			expect(bad.status).toBe(400);
			expect((await bad.json()).error.code).toBe("INVALID_BODY");
		} finally {
			sqlite.close();
		}
	});
});

describe("requestCode", () => {
	it.each<[string, string, number, string]>([
		["missing cap token", "", 400, "CAPTCHA_REQUIRED"],
		["forged cap token", "forged", 403, "CAPTCHA_INVALID"],
	])("rejects %s without sending mail", async (_name, capToken, status, code) => {
		const { env, sqlite } = await makeEmailEnv();
		try {
			const dove = stubDove(env);
			const res = await requestCode(await makeReq({ email: EMAIL, capToken }), env);
			expect(res.status).toBe(status);
			expect((await res.json()).error.code).toBe(code);
			expect(dove.calls).toBe(0);
		} finally {
			sqlite.close();
		}
	});

	it.each<[string, Record<string, unknown>, EnvOpts, number, string]>([
		["missing email", {}, {}, 400, "EMAIL_INVALID"],
		["malformed email", { email: "not-an-email" }, {}, 400, "EMAIL_INVALID"],
		[
			"already verified",
			{ email: EMAIL },
			{ verifiedAt: 1700000000 },
			403,
			"EMAIL_ALREADY_VERIFIED",
		],
		[
			"email owned",
			{ email: "taken@example.com" },
			{ otherEmailOwner: "taken@example.com" },
			409,
			"EMAIL_ALREADY_IN_USE",
		],
		[
			"owned (case-insensitive)",
			{ email: "Taken@EXAMPLE.com" },
			{ otherEmailOwner: "taken@example.com" },
			409,
			"EMAIL_ALREADY_IN_USE",
		],
	])("rejects %s", async (_name, body, envOpts, status, code) => {
		const { env, sqlite } = await makeEmailEnv(envOpts);
		try {
			const res = await requestCode(await makeReq(body), env);
			expect(res.status).toBe(status);
			expect((await res.json()).error.code).toBe(code);
		} finally {
			sqlite.close();
		}
	});

	it("persists D1 record (never KV), releases lock, returns masked recipient, and sends dove payload", async () => {
		const { env, kv, sqlite, readCodeRow, readLockRow } = await makeEmailEnv();
		try {
			const dove = stubDove(env);
			const res = await requestCode(await makeReq({ email: "User@Example.COM" }), env);
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({
				sent_to: "u***@example.com",
				expires_in: CODE_TTL_SECONDS,
			});

			const rec = readCodeRow();
			expect(rec).not.toBeNull();
			expect(rec?.code_hmac).toMatch(/^[0-9a-f]{64}$/);
			expect(rec).toMatchObject({
				pending_email: "User@Example.COM",
				pending_email_normalized: EMAIL,
				attempts: 0,
				locked_at: null,
				consumed_at: null,
			});
			expect((rec?.expires_at ?? 0) - (rec?.last_sent_at ?? 0)).toBe(CODE_TTL_SECONDS);
			expect(readLockRow()).toBeNull();
			expect(kv.put).not.toHaveBeenCalled();

			expect(dove.lastInput).toMatchObject({ to: "User@Example.COM", template: "verify-email" });
			expect(Object.keys(dove.lastInput?.variables ?? {})).toEqual(["code"]);
			expect(dove.lastInput?.variables.code).toMatch(/^\d{6}$/);
			expect(dove.lastInput?.idempotencyKey).toMatch(/^7:[0-9a-f]{16}$/);
		} finally {
			sqlite.close();
		}
	});

	it("honors DOVE_TEMPLATE_SLUG override and 500s when EMAIL_VERIFY_HMAC_KEY is missing", async () => {
		const { env, sqlite } = await makeEmailEnv();
		try {
			const dove = stubDove(env);
			env.DOVE_TEMPLATE_SLUG = "verify-email-canary";
			expect((await requestCode(await makeReq({ email: EMAIL }), env)).status).toBe(200);
			expect(dove.lastInput?.template).toBe("verify-email-canary");
			expect(Object.keys(dove.lastInput?.variables ?? {})).toEqual(["code"]);
		} finally {
			sqlite.close();
		}

		const noKey = await makeEmailEnv();
		try {
			(noKey.env as { EMAIL_VERIFY_HMAC_KEY?: string }).EMAIL_VERIFY_HMAC_KEY = undefined;
			expect((await requestCode(await makeReq({ email: EMAIL }), noKey.env)).status).toBe(500);
		} finally {
			noKey.sqlite.close();
		}
	});

	it("returns 502 EMAIL_PROVIDER_FAILED, releases lock, logs masked recipient, and keeps D1 clean", async () => {
		const { env, sqlite, readCodeRow, readLockRow } = await makeEmailEnv();
		stubDove(env, "fail");
		const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
		try {
			const res = await requestCode(await makeReq({ email: EMAIL }), env);
			expect(res.status).toBe(502);
			const body = await res.json();
			expect(body.error.code).toBe("EMAIL_PROVIDER_FAILED");
			expect(body.error.details).toBeUndefined();
			expect(readCodeRow()).toBeNull();
			expect(readLockRow()).toBeNull();
			expect(warnSpy).toHaveBeenCalledTimes(1);
			const logged = String(warnSpy.mock.calls[0]?.[0]);
			expect(logged).toContain("upstream_code=recipient_not_found");
			expect(logged).toContain("u***@example.com");
			expect(logged).not.toContain(EMAIL);
		} finally {
			warnSpy.mockRestore();
			sqlite.close();
		}
	});

	it("enforces 60s resend throttle and allows resend after window elapses", async () => {
		const now = Math.floor(Date.now() / 1000);
		const blocked = await makeEmailEnv({ seedCode: { lastSentAt: now - 5 } });
		try {
			const doveBlocked = stubDove(blocked.env);
			const res1 = await requestCode(await makeReq({ email: EMAIL }), blocked.env);
			expect(res1.status).toBe(429);
			const b1 = await res1.json();
			expect(b1.error.code).toBe("CODE_RESEND_THROTTLED");
			expect(b1.error.details.next_resend_allowed_at).toBe(now - 5 + 60);
			expect(doveBlocked.calls).toBe(0);
			expect(blocked.readCodeRow()?.last_sent_at).toBe(now - 5);
		} finally {
			blocked.sqlite.close();
		}

		const allowed = await makeEmailEnv({
			seedCode: { lastSentAt: now - 120, attempts: 5, lockedAt: now - 100 },
		});
		try {
			const oldHmac = allowed.readCodeRow()?.code_hmac;
			stubDove(allowed.env);
			expect((await requestCode(await makeReq({ email: EMAIL }), allowed.env)).status).toBe(200);
			const updated = allowed.readCodeRow();
			expect(updated?.last_sent_at).toBeGreaterThan(now - 120);
			expect(updated?.code_hmac).not.toBe(oldHmac);
			expect(updated?.attempts).toBe(0);
			expect(updated?.locked_at).toBeNull();
		} finally {
			allowed.sqlite.close();
		}
	});

	it("blocks on active send-lock, takes over expired lock, and serializes concurrent requestCode races", async () => {
		const now = Math.floor(Date.now() / 1000);
		const locked = await makeEmailEnv({ seedLockExpiresAt: now + 60 });
		try {
			const doveLocked = stubDove(locked.env);
			const res = await requestCode(await makeReq({ email: EMAIL }), locked.env);
			expect(res.status).toBe(429);
			expect((await res.json()).error.code).toBe("CODE_RESEND_THROTTLED");
			expect(doveLocked.calls).toBe(0);
			expect(locked.readCodeRow()).toBeNull();
		} finally {
			locked.sqlite.close();
		}

		const stale = await makeEmailEnv({ seedLockExpiresAt: now - 5 });
		try {
			stubDove(stale.env);
			const res = await requestCode(await makeReq({ email: EMAIL }), stale.env);
			expect(res.status).toBe(200);
			expect(stale.readLockRow()).toBeNull();
		} finally {
			stale.sqlite.close();
		}

		const raced = await makeEmailEnv({ capTokens: ["tok-a", "tok-b"] });
		try {
			const doveRaced = stubDove(raced.env);
			const [a, b] = await Promise.all([
				requestCode(await makeReq({ email: EMAIL, capToken: "tok-a" }), raced.env),
				requestCode(await makeReq({ email: EMAIL, capToken: "tok-b" }), raced.env),
			]);
			expect([a.status, b.status].sort()).toEqual([200, 429]);
			expect(doveRaced.calls).toBe(1);
			expect(raced.readLockRow()).toBeNull();
			expect(raced.readCodeRow()?.attempts).toBe(0);
		} finally {
			raced.sqlite.close();
		}
	});
});

describe("verifyCode", () => {
	it.each<[string, Record<string, unknown>, number, string]>([
		["missing email", { code: "123456" }, 400, "EMAIL_INVALID"],
		["non-6-digit code", { email: EMAIL, code: "12345" }, 400, "CODE_FORMAT_INVALID"],
		["non-digit code", { email: EMAIL, code: "abcdef" }, 400, "CODE_FORMAT_INVALID"],
		["no D1 record", { email: EMAIL, code: "123456" }, 404, "CODE_NOT_FOUND"],
	])("rejects %s", async (_name, body, status, code) => {
		const { env, sqlite } = await makeEmailEnv();
		try {
			const res = await verifyCode(await makeReq(body), env);
			expect(res.status).toBe(status);
			expect((await res.json()).error.code).toBe(code);
		} finally {
			sqlite.close();
		}
	});

	it("verifies code, marks D1 record consumed, and tolerates email case/whitespace", async () => {
		const run1 = await makeEmailEnv({ seedCode: { emailDisplay: "User@Example.com" } });
		try {
			const res1 = await verifyCode(await makeReq({ email: EMAIL, code: "123456" }), run1.env);
			expect(res1.status).toBe(200);
			const b1 = await res1.json();
			expect(b1.data.verified).toBe(true);
			expect(b1.data.verified_at).toBeGreaterThan(0);
			expect(run1.readCodeRow()?.consumed_at).not.toBeNull();
		} finally {
			run1.sqlite.close();
		}

		const run2 = await makeEmailEnv({ seedCode: {} });
		try {
			expect(
				(
					await verifyCode(
						await makeReq({ email: "  USER@Example.COM  ", code: "123456" }),
						run2.env,
					)
				).status,
			).toBe(200);
		} finally {
			run2.sqlite.close();
		}
	});

	type VerifyCase = {
		s?: EnvOpts["seedCode"];
		e?: Omit<EnvOpts, "seedCode">;
		b?: Record<string, unknown>;
		att?: number;
		rem?: number;
		locked?: boolean;
		consumed?: boolean;
	};

	it.each<[string, number, string, VerifyCase]>([
		[
			"email mismatch",
			409,
			"EMAIL_CODE_EMAIL_MISMATCH",
			{
				s: { emailNorm: "pending@example.com" },
				b: { email: "different@example.com" },
				att: 0,
				locked: false,
				consumed: false,
			},
		],
		[
			"D1 unique error",
			409,
			"EMAIL_ALREADY_IN_USE",
			{ e: { updateThrows: UNIQUE_ERR }, consumed: false },
		],
		["0-changes race", 403, "EMAIL_ALREADY_VERIFIED", { e: { updateChanges: 0 } }],
		["verified out-of-band", 403, "EMAIL_ALREADY_VERIFIED", { e: { verifiedAt: 1700000000 } }],
		[
			"wrong code",
			403,
			"CODE_INVALID",
			{ b: { code: "999999" }, att: 1, rem: 4, locked: false, consumed: false },
		],
		[
			"5th wrong attempt",
			403,
			"CODE_LOCKED",
			{ s: { attempts: 4 }, b: { code: "999999" }, att: 5, locked: true, consumed: false },
		],
		["expired record", 404, "CODE_NOT_FOUND", { s: { exp: 1 } }],
	])("handles %s", async (_name, status, code, c) => {
		const { env, sqlite, readCodeRow } = await makeEmailEnv({
			...c.e,
			seedCode: c.s ?? {},
		});
		try {
			const res = await verifyCode(await makeReq({ email: EMAIL, code: "123456", ...c.b }), env);
			expect(res.status).toBe(status);
			const body = await res.json();
			expect(body.error.code).toBe(code);
			if (c.rem !== undefined) expect(body.error.details.attempts_remaining).toBe(c.rem);
			const row = readCodeRow();
			if (c.att !== undefined) expect(row?.attempts).toBe(c.att);
			if (c.locked !== undefined) expect(row?.locked_at !== null).toBe(c.locked);
			if (c.consumed !== undefined) expect(row?.consumed_at !== null).toBe(c.consumed);
		} finally {
			sqlite.close();
		}
	});

	it("atomically locks at 5 attempts under concurrent wrong guesses and rejects valid code afterward", async () => {
		const { env, sqlite, readCodeRow } = await makeEmailEnv({ seedCode: { code: "654321" } });
		try {
			const reqs = await Promise.all(
				Array.from({ length: 10 }, (_, idx) =>
					makeReq({ email: EMAIL, code: String(idx).padStart(6, "0") }),
				),
			);
			const responses = await Promise.all(reqs.map((req) => verifyCode(req, env)));
			const bodies = (await Promise.all(responses.map((r) => r.json()))) as {
				error: { code: string; details?: { attempts_remaining?: number } };
			}[];

			const invalidBodies = bodies.filter((b) => b.error.code === "CODE_INVALID");
			const lockedBodies = bodies.filter((b) => b.error.code === "CODE_LOCKED");
			expect(invalidBodies).toHaveLength(MAX_ATTEMPTS - 1);
			expect(lockedBodies).toHaveLength(10 - (MAX_ATTEMPTS - 1));
			expect(
				invalidBodies
					.map((b) => b.error.details?.attempts_remaining)
					.sort((a, b) => (a ?? 0) - (b ?? 0)),
			).toEqual([1, 2, 3, 4]);

			const row = readCodeRow();
			expect(row?.attempts).toBe(MAX_ATTEMPTS);
			expect(row?.locked_at).not.toBeNull();
			expect(row?.consumed_at).toBeNull();

			const validAfterLock = await verifyCode(await makeReq({ email: EMAIL, code: "654321" }), env);
			expect(validAfterLock.status).toBe(403);
			expect((await validAfterLock.json()).error.code).toBe("CODE_LOCKED");
		} finally {
			sqlite.close();
		}
	});

	it("atomically consumes a valid code only once under concurrent submissions", async () => {
		const { env, sqlite, readCodeRow } = await makeEmailEnv({ seedCode: { code: "654321" } });
		try {
			const reqs = await Promise.all(
				Array.from({ length: 5 }, () => makeReq({ email: EMAIL, code: "654321" })),
			);
			const responses = await Promise.all(reqs.map((req) => verifyCode(req, env)));
			const ok = responses.filter((r) => r.status === 200);
			const rejected = responses.filter((r) => r.status !== 200);
			expect(ok).toHaveLength(1);
			expect(rejected).toHaveLength(4);
			expect(readCodeRow()?.consumed_at).not.toBeNull();
		} finally {
			sqlite.close();
		}
	});

	it("cleanupEmailVerificationState removes expired codes and send locks only", async () => {
		const now = Math.floor(Date.now() / 1000);
		const { env, sqlite } = await makeEmailEnv({
			seedCode: { exp: now - 10 },
			seedLockExpiresAt: now - 10,
		});
		try {
			sqlite
				.prepare(
					"INSERT INTO email_verification_codes (user_id, code_hmac, pending_email, pending_email_normalized, attempts, expires_at, last_sent_at) VALUES (8, 'h', 'b@example.com', 'b@example.com', 0, ?, ?)",
				)
				.run(now + 600, now);
			sqlite
				.prepare("INSERT INTO email_verification_send_locks (user_id, expires_at) VALUES (8, ?)")
				.run(now + 60);

			const removed = await cleanupEmailVerificationState(env, now);
			expect(removed).toBe(2);

			const codes = sqlite.prepare("SELECT user_id FROM email_verification_codes").all() as {
				user_id: number;
			}[];
			const locks = sqlite.prepare("SELECT user_id FROM email_verification_send_locks").all() as {
				user_id: number;
			}[];
			expect(codes).toEqual([{ user_id: 8 }]);
			expect(locks).toEqual([{ user_id: 8 }]);
		} finally {
			sqlite.close();
		}
	});
});

describe("correctPendingEmail", () => {
	it.each<[string, EnvOpts, number, string, string?]>([
		["malformed email", {}, 400, "EMAIL_INVALID", "not-an-email"],
		["missing user row", { missingUser: true }, 404, "USER_NOT_FOUND"],
		["already verified", { verifiedAt: 1700000000 }, 403, "EMAIL_NOT_CORRECTABLE"],
		["correction already used", { changedAt: 1700000000 }, 403, "EMAIL_CORRECTION_USED"],
		["owned by another user", { otherEmailOwner: "new@example.com" }, 409, "EMAIL_ALREADY_IN_USE"],
		["unique-index throw", { updateThrows: UNIQUE_ERR }, 409, "EMAIL_ALREADY_IN_USE"],
		[
			"0-changes race",
			{ updateChanges: 0, freshAfterRace: { email_verified_at: 0, email_changed_at: 1700000001 } },
			403,
			"EMAIL_CORRECTION_USED",
		],
	])("rejects %s", async (_name, envOpts, status, code, email = "new@example.com") => {
		const { env, sqlite } = await makeEmailEnv(envOpts);
		try {
			const res = await correctPendingEmail(await makeReq({ email }), env);
			expect(res.status).toBe(status);
			expect((await res.json()).error.code).toBe(code);
		} finally {
			sqlite.close();
		}
	});

	it("returns 400 EMAIL_UNCHANGED without consuming one-shot or clearing pending D1 code", async () => {
		const { env, sqlite, calls, readCodeRow } = await makeEmailEnv({
			emailNormalized: "alice@example.com",
			seedCode: { emailNorm: "alice@example.com" },
		});
		try {
			const res = await correctPendingEmail(await makeReq({ email: "  ALICE@Example.com  " }), env);
			expect(res.status).toBe(400);
			expect((await res.json()).error.code).toBe("EMAIL_UNCHANGED");
			expect(calls.find((c) => c.sql.startsWith("UPDATE users SET email"))).toBeUndefined();
			expect(readCodeRow()).not.toBeNull();
		} finally {
			sqlite.close();
		}
	});

	it("writes new email + email_changed_at and clears pending D1 code and send lock", async () => {
		const now = Math.floor(Date.now() / 1000);
		const { env, sqlite, calls, readCodeRow, readLockRow } = await makeEmailEnv({
			seedCode: {},
			seedLockExpiresAt: now + 60,
		});
		try {
			const res = await correctPendingEmail(await makeReq({ email: "  NEW@example.com  " }), env);
			expect(res.status).toBe(200);
			expect((await res.json()).data.email_changed_at).toBeGreaterThan(0);

			const upd = calls.find((c) => c.sql.startsWith("UPDATE users SET email"));
			expect(upd?.params.slice(0, 2)).toEqual(["NEW@example.com", "new@example.com"]);
			expect(typeof upd?.params[2]).toBe("number");
			expect(upd?.params[3]).toBe(7);
			expect(readCodeRow()).toBeNull();
			expect(readLockRow()).toBeNull();
		} finally {
			sqlite.close();
		}
	});
});
