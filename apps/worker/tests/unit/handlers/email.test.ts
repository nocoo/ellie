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
	type CodeRecord,
	codeKvKey,
	computeCodeHmac,
	sendLockKvKey,
} from "../../../src/lib/email-verify";
import type { Env } from "../../../src/lib/env";
import { createJwt } from "../../../src/lib/jwt";
import {
	CapMemoryStore,
	createMockDb,
	createMockKV,
	TEST_CAP_SECRET,
	TEST_CAP_TOKEN,
	wrapDbWithCapStore,
} from "../../helpers";

const HMAC_KEY = "test-hmac-key-do-not-use-in-prod";
const JWT_SECRET = "test-jwt-secret-for-hs256";
const EMAIL = "user@example.com";
const UNIQUE_ERR = new Error("D1_ERROR: UNIQUE constraint failed: users.email_normalized");
const cRow = (email_verified_at: number, email_changed_at: number, email_normalized?: string) => ({
	email_verified_at,
	email_changed_at,
	...(email_normalized !== undefined ? { email_normalized } : {}),
});
const readRec = async (kv: KVNamespace) =>
	JSON.parse((await kv.get(codeKvKey(7))) as string) as CodeRecord;

type CorrectRow = {
	email_verified_at: number;
	email_changed_at: number;
	email_normalized?: string;
};
type EnvOpts = {
	verifiedAt?: number;
	missingUser?: boolean;
	row?: CorrectRow | null;
	freshRow?: CorrectRow | null;
	kv?: Record<string, string>;
	updateThrows?: Error;
	updateChanges?: number;
	emailOwner?: { id: number } | null;
	capTokens?: string[];
};

function makeEmailEnv(opts: EnvOpts = {}) {
	const evAt = opts.verifiedAt ?? 0;
	const row = "row" in opts ? opts.row : { email_verified_at: evAt, email_changed_at: 0 };
	const noUser = opts.missingUser || row === null;
	const { db: baseDb, calls } = createMockDb({
		firstResults: {
			"SELECT role, status FROM users": noUser ? null : { role: 0, status: 0 },
			"SELECT email_verified_at, username FROM users": noUser
				? null
				: { email_verified_at: evAt, username: "alice" },
			"SELECT email_verified_at, email_changed_at, email_normalized FROM users": row,
			"SELECT email_verified_at, email_changed_at FROM users": opts.freshRow ?? row,
			"SELECT id FROM users WHERE email_normalized": opts.emailOwner ?? null,
		},
	});
	let reads = 0;
	const origPrepare = baseDb.prepare;
	const wrappedDb = {
		...baseDb,
		prepare: (sql: string) => {
			const stmt = origPrepare(sql);
			const origBind = stmt.bind;
			if (
				sql.startsWith("SELECT email_verified_at, email_changed_at, email_normalized FROM users")
			) {
				stmt.bind = (...p: unknown[]) => {
					const b = origBind(...p);
					b.first = async () => (++reads === 1 ? row : (opts.freshRow ?? row));
					return b;
				};
			} else if (sql.startsWith("UPDATE users SET email")) {
				stmt.bind = (...p: unknown[]) => {
					const b = origBind(...p);
					b.run = async () => {
						if (opts.updateThrows) throw opts.updateThrows;
						return { success: true, meta: { last_row_id: 1, changes: opts.updateChanges ?? 1 } };
					};
					return b;
				};
			}
			return stmt;
		},
	} as unknown as D1Database;

	const kv = createMockKV(opts.kv ?? {});
	const { db } = wrapDbWithCapStore(
		wrappedDb,
		new CapMemoryStore(opts.capTokens ?? [TEST_CAP_TOKEN]),
	);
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
	return { env, kv, calls };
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
		const { env } = makeEmailEnv();
		expect((await fn(await makeReq(body, { noAuth: true }), env)).status).toBe(401);
		const bad = await fn(await makeReq(undefined, { rawBody: "not json" }), env);
		expect(bad.status).toBe(400);
		expect((await bad.json()).error.code).toBe("INVALID_BODY");
	});
});

describe("requestCode", () => {
	it.each<[string, string, number, string]>([
		["missing cap token", "", 400, "CAPTCHA_REQUIRED"],
		["forged cap token", "forged", 403, "CAPTCHA_INVALID"],
	])("rejects %s without sending mail", async (_name, capToken, status, code) => {
		const { env } = makeEmailEnv();
		const dove = stubDove(env);
		const res = await requestCode(await makeReq({ email: EMAIL, capToken }), env);
		expect(res.status).toBe(status);
		expect((await res.json()).error.code).toBe(code);
		expect(dove.calls).toBe(0);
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
			{ emailOwner: { id: 999 } },
			409,
			"EMAIL_ALREADY_IN_USE",
		],
		[
			"owned (case-insensitive)",
			{ email: "Taken@EXAMPLE.com" },
			{ emailOwner: { id: 999 } },
			409,
			"EMAIL_ALREADY_IN_USE",
		],
	])("rejects %s", async (_name, body, envOpts, status, code) => {
		const res = await requestCode(await makeReq(body), makeEmailEnv(envOpts).env);
		expect(res.status).toBe(status);
		expect((await res.json()).error.code).toBe(code);
	});

	it("persists KV record, releases lock, returns masked recipient, and sends dove payload", async () => {
		const { env, kv } = makeEmailEnv({ emailOwner: null });
		const dove = stubDove(env);
		const res = await requestCode(await makeReq({ email: "User@Example.COM" }), env);
		expect(res.status).toBe(200);
		expect((await res.json()).data).toMatchObject({
			sent_to: "u***@example.com",
			expires_in: CODE_TTL_SECONDS,
		});

		const rec = await readRec(kv);
		expect(rec.codeHmac).toMatch(/^[0-9a-f]{64}$/);
		expect(rec).toMatchObject({
			pendingEmail: "User@Example.COM",
			pendingEmailNormalized: EMAIL,
			attempts: 0,
		});
		expect(rec.lastSentAt).toBeGreaterThan(0);
		expect(rec.expiresAt - rec.lastSentAt).toBe(CODE_TTL_SECONDS);
		expect(await kv.get(sendLockKvKey(7))).toBeNull();

		expect(dove.lastInput).toMatchObject({ to: "User@Example.COM", template: "verify-email" });
		expect(Object.keys(dove.lastInput?.variables ?? {})).toEqual(["code"]);
		expect(dove.lastInput?.variables.code).toMatch(/^\d{6}$/);
		expect(dove.lastInput?.idempotencyKey).toMatch(/^7:[0-9a-f]{16}$/);
	});

	it("honors DOVE_TEMPLATE_SLUG override and 500s when EMAIL_VERIFY_HMAC_KEY is missing", async () => {
		const { env } = makeEmailEnv();
		const dove = stubDove(env);
		env.DOVE_TEMPLATE_SLUG = "verify-email-canary";
		expect((await requestCode(await makeReq({ email: EMAIL }), env)).status).toBe(200);
		expect(dove.lastInput?.template).toBe("verify-email-canary");
		expect(Object.keys(dove.lastInput?.variables ?? {})).toEqual(["code"]);

		const noKey = makeEmailEnv().env;
		(noKey as { EMAIL_VERIFY_HMAC_KEY?: string }).EMAIL_VERIFY_HMAC_KEY = undefined;
		expect((await requestCode(await makeReq({ email: EMAIL }), noKey)).status).toBe(500);
	});

	it("returns 502 EMAIL_PROVIDER_FAILED, releases lock, logs masked recipient, and keeps KV clean", async () => {
		const { env, kv } = makeEmailEnv();
		stubDove(env, "fail");
		const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
		try {
			const res = await requestCode(await makeReq({ email: EMAIL }), env);
			expect(res.status).toBe(502);
			const body = await res.json();
			expect(body.error.code).toBe("EMAIL_PROVIDER_FAILED");
			expect(body.error.details).toBeUndefined();
			expect(await kv.get(codeKvKey(7))).toBeNull();
			expect(await kv.get(sendLockKvKey(7))).toBeNull();
			expect(warnSpy).toHaveBeenCalledTimes(1);
			const logged = String(warnSpy.mock.calls[0]?.[0]);
			expect(logged).toContain("upstream_code=recipient_not_found");
			expect(logged).toContain("u***@example.com");
			expect(logged).not.toContain(EMAIL);
		} finally {
			warnSpy.mockRestore();
		}
	});

	it("enforces 60s resend throttle and allows resend after window elapses", async () => {
		const now = Math.floor(Date.now() / 1000);
		const base: CodeRecord = {
			codeHmac: "f".repeat(64),
			pendingEmail: EMAIL,
			pendingEmailNormalized: EMAIL,
			expiresAt: now + 600,
			attempts: 0,
			lastSentAt: now - 5,
		};
		const blocked = makeEmailEnv({ kv: { [codeKvKey(7)]: JSON.stringify(base) } });
		const doveBlocked = stubDove(blocked.env);
		const res1 = await requestCode(await makeReq({ email: EMAIL }), blocked.env);
		expect(res1.status).toBe(429);
		const b1 = await res1.json();
		expect(b1.error.code).toBe("CODE_RESEND_THROTTLED");
		expect(b1.error.details.next_resend_allowed_at).toBe(base.lastSentAt + 60);
		expect(doveBlocked.calls).toBe(0);
		expect((await readRec(blocked.kv)).lastSentAt).toBe(base.lastSentAt);

		const old: CodeRecord = { ...base, lastSentAt: now - 120 };
		const allowed = makeEmailEnv({ kv: { [codeKvKey(7)]: JSON.stringify(old) } });
		stubDove(allowed.env);
		expect((await requestCode(await makeReq({ email: EMAIL }), allowed.env)).status).toBe(200);
		const updated = await readRec(allowed.kv);
		expect(updated.lastSentAt).toBeGreaterThan(old.lastSentAt);
		expect(updated.codeHmac).not.toBe(old.codeHmac);
	});

	it("blocks on in-flight send-lock and serializes concurrent requestCode races", async () => {
		const locked = makeEmailEnv({ kv: { [sendLockKvKey(7)]: "1" } });
		const doveLocked = stubDove(locked.env);
		const res = await requestCode(await makeReq({ email: EMAIL }), locked.env);
		expect(res.status).toBe(429);
		expect((await res.json()).error.code).toBe("CODE_RESEND_THROTTLED");
		expect(doveLocked.calls).toBe(0);
		expect(await locked.kv.get(codeKvKey(7))).toBeNull();

		const raced = makeEmailEnv({ capTokens: ["tok-a", "tok-b"] });
		const doveRaced = stubDove(raced.env);
		const [a, b] = await Promise.all([
			requestCode(await makeReq({ email: EMAIL, capToken: "tok-a" }), raced.env),
			requestCode(await makeReq({ email: EMAIL, capToken: "tok-b" }), raced.env),
		]);
		expect([a.status, b.status].sort()).toEqual([200, 429]);
		expect(doveRaced.calls).toBe(1);
		expect(await raced.kv.get(sendLockKvKey(7))).toBeNull();
		expect((await readRec(raced.kv)).attempts).toBe(0);
	});
});

describe("verifyCode", () => {
	async function seed(
		over: { emailDisplay?: string; emailNorm?: string; attempts?: number; exp?: number } = {},
	) {
		const emailNormalized = over.emailNorm ?? EMAIL;
		const now = Math.floor(Date.now() / 1000);
		const record: CodeRecord = {
			codeHmac: await computeCodeHmac(HMAC_KEY, 7, emailNormalized, "123456"),
			pendingEmail: over.emailDisplay ?? emailNormalized,
			pendingEmailNormalized: emailNormalized,
			expiresAt: over.exp ?? now + 600,
			attempts: over.attempts ?? 0,
			lastSentAt: now - 30,
		};
		return { [codeKvKey(7)]: JSON.stringify(record) };
	}

	it.each<[string, Record<string, unknown>, number, string]>([
		["missing email", { code: "123456" }, 400, "EMAIL_INVALID"],
		["non-6-digit code", { email: EMAIL, code: "12345" }, 400, "CODE_FORMAT_INVALID"],
		["non-digit code", { email: EMAIL, code: "abcdef" }, 400, "CODE_FORMAT_INVALID"],
		["no KV record", { email: EMAIL, code: "123456" }, 404, "CODE_NOT_FOUND"],
	])("rejects %s", async (_name, body, status, code) => {
		const res = await verifyCode(await makeReq(body), makeEmailEnv().env);
		expect(res.status).toBe(status);
		expect((await res.json()).error.code).toBe(code);
	});

	it("verifies code, deletes KV record, and tolerates email case/whitespace", async () => {
		const run1 = makeEmailEnv({ kv: await seed({ emailDisplay: "User@Example.com" }) });
		const res1 = await verifyCode(await makeReq({ email: EMAIL, code: "123456" }), run1.env);
		expect(res1.status).toBe(200);
		const b1 = await res1.json();
		expect(b1.data.verified).toBe(true);
		expect(b1.data.verified_at).toBeGreaterThan(0);
		expect(await run1.kv.get(codeKvKey(7))).toBeNull();

		const run2 = makeEmailEnv({ kv: await seed() });
		expect(
			(await verifyCode(await makeReq({ email: "  USER@Example.COM  ", code: "123456" }), run2.env))
				.status,
		).toBe(200);
	});

	type VerifyCase = {
		s?: Parameters<typeof seed>[0];
		e?: EnvOpts;
		b?: Record<string, unknown>;
		kvDel?: boolean;
		att?: number;
		rem?: number;
	};

	it.each<[string, number, string, VerifyCase]>([
		[
			"email mismatch",
			409,
			"EMAIL_CODE_EMAIL_MISMATCH",
			{
				s: { emailNorm: "pending@example.com" },
				b: { email: "different@example.com" },
				kvDel: false,
				att: 0,
			},
		],
		[
			"D1 unique error",
			409,
			"EMAIL_ALREADY_IN_USE",
			{ e: { updateThrows: UNIQUE_ERR }, kvDel: false },
		],
		["0-changes race", 403, "EMAIL_ALREADY_VERIFIED", { e: { updateChanges: 0 } }],
		["verified out-of-band", 403, "EMAIL_ALREADY_VERIFIED", { e: { verifiedAt: 1700000000 } }],
		["wrong code", 403, "CODE_INVALID", { b: { code: "999999" }, kvDel: false, att: 1, rem: 4 }],
		[
			"5th wrong attempt",
			403,
			"CODE_LOCKED",
			{ s: { attempts: 4 }, b: { code: "999999" }, kvDel: true },
		],
		["expired record", 404, "CODE_NOT_FOUND", { s: { exp: 1 }, kvDel: true }],
	])("handles %s", async (_name, status, code, c) => {
		const { env, kv } = makeEmailEnv({ ...c.e, kv: await seed(c.s) });
		const res = await verifyCode(await makeReq({ email: EMAIL, code: "123456", ...c.b }), env);
		expect(res.status).toBe(status);
		const body = await res.json();
		expect(body.error.code).toBe(code);
		if (c.rem !== undefined) expect(body.error.details.attempts_remaining).toBe(c.rem);
		const raw = await kv.get(codeKvKey(7));
		if (c.kvDel === true) expect(raw).toBeNull();
		if (c.kvDel === false) expect(raw).not.toBeNull();
		if (c.att !== undefined) expect((JSON.parse(raw as string) as CodeRecord).attempts).toBe(c.att);
	});
});

describe("correctPendingEmail", () => {
	it.each<[string, EnvOpts, number, string, string?]>([
		["malformed email", {}, 400, "EMAIL_INVALID", "not-an-email"],
		["missing user row", { row: null }, 404, "USER_NOT_FOUND"],
		["already verified", { row: cRow(1700000000, 0) }, 403, "EMAIL_NOT_CORRECTABLE"],
		["correction already used", { row: cRow(0, 1700000000) }, 403, "EMAIL_CORRECTION_USED"],
		["owned by another user", { emailOwner: { id: 99 } }, 409, "EMAIL_ALREADY_IN_USE"],
		["unique-index throw", { updateThrows: UNIQUE_ERR }, 409, "EMAIL_ALREADY_IN_USE"],
		[
			"0-changes race",
			{ updateChanges: 0, freshRow: cRow(0, 1700000001) },
			403,
			"EMAIL_CORRECTION_USED",
		],
	])("rejects %s", async (_name, envOpts, status, code, email = "new@example.com") => {
		const res = await correctPendingEmail(await makeReq({ email }), makeEmailEnv(envOpts).env);
		expect(res.status).toBe(status);
		expect((await res.json()).error.code).toBe(code);
	});

	it("returns 400 EMAIL_UNCHANGED without consuming one-shot or evicting KV", async () => {
		const { env, kv, calls } = makeEmailEnv({ row: cRow(0, 0, "alice@example.com") });
		await kv.put(codeKvKey(7), "{}");
		const res = await correctPendingEmail(await makeReq({ email: "  ALICE@Example.com  " }), env);
		expect(res.status).toBe(400);
		expect((await res.json()).error.code).toBe("EMAIL_UNCHANGED");
		expect(calls.find((c) => c.sql.startsWith("UPDATE users SET email"))).toBeUndefined();
		expect(await kv.get(codeKvKey(7))).toBe("{}");
	});

	it("writes new email + email_changed_at and evicts pending KV code", async () => {
		const { env, kv, calls } = makeEmailEnv();
		await kv.put(codeKvKey(7), "{}");
		const res = await correctPendingEmail(await makeReq({ email: "  NEW@example.com  " }), env);
		expect(res.status).toBe(200);
		expect((await res.json()).data.email_changed_at).toBeGreaterThan(0);

		const upd = calls.find((c) => c.sql.startsWith("UPDATE users SET email"));
		expect(upd?.params.slice(0, 2)).toEqual(["NEW@example.com", "new@example.com"]);
		expect(typeof upd?.params[2]).toBe("number");
		expect(upd?.params[3]).toBe(7);
		expect(await kv.get(codeKvKey(7))).toBeNull();
	});
});
