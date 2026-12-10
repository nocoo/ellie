import { EMAIL_NOT_VERIFIED_PAYLOAD } from "@ellie/types";
import { describe, expect, it } from "vitest";
import type { Env } from "../../../src/lib/env";
import { createJwt } from "../../../src/lib/jwt";
import {
	authMiddleware,
	authMiddlewareVerified,
	moderationMiddleware,
	optionalAuth,
	optionalAuthVerified,
	requireVerifiedEmail,
} from "../../../src/middleware/auth";
import { createMockDb, makeEnv, TEST_JWT_SECRET } from "../../helpers";

type DbUser = { role: number; status: number; email_verified_at?: number } | null;

function makeDbEnv(dbUser: DbUser = { role: 0, status: 0, email_verified_at: 1700000000 }): Env {
	const row =
		dbUser === null
			? null
			: {
					role: dbUser.role,
					status: dbUser.status,
					email_verified_at: dbUser.email_verified_at ?? 1700000000,
				};
	const { db } = createMockDb({
		firstResults: {
			"SELECT role, status, email_verified_at FROM users": row,
			"SELECT role, status FROM users":
				dbUser === null ? null : { role: dbUser.role, status: dbUser.status },
		},
	});
	return makeEnv({ DB: db });
}

function makeToken(userId: number, role: number, ttlSec = 3600, secret = TEST_JWT_SECRET) {
	return createJwt({ userId, role, exp: Math.floor(Date.now() / 1000) + ttlSec }, secret);
}

function reqWithAuth(path: string, authHeader?: string): Request {
	return new Request(`https://example.com${path}`, {
		headers: authHeader ? { Authorization: authHeader } : {},
	});
}

describe("authMiddleware", () => {
	const env = makeEnv();

	it.each<[string, () => Promise<string | undefined>, string?]>([
		["missing Authorization header", async () => undefined, "UNAUTHORIZED"],
		["non-Bearer scheme", async () => "Basic token123", "UNAUTHORIZED"],
		["bare Bearer without token", async () => "Bearer"],
		["invalid token format", async () => "Bearer invalid_token", "INVALID_TOKEN"],
		[
			"token signed with wrong secret",
			async () => `Bearer ${await makeToken(1, 0, 3600, "wrong-secret-key")}`,
			"INVALID_TOKEN",
		],
		["expired token", async () => `Bearer ${await makeToken(1, 0, -3600)}`, "TOKEN_EXPIRED"],
	])("returns 401 for %s", async (_name, getHeader, expectedCode) => {
		const result = await authMiddleware(reqWithAuth("/api/v1/threads", await getHeader()), env);
		expect(result).toBeInstanceOf(Response);
		const res = result as Response;
		expect(res.status).toBe(401);
		if (expectedCode) {
			expect(((await res.json()) as { error: { code: string } }).error.code).toBe(expectedCode);
		}
	});

	it.each<[number, number, number]>([
		[123, 2, 3600],
		[999, 1, 7200],
		[50, 0, 3600],
	])("returns userId=%i role=%i for valid token", async (userId, role, ttl) => {
		const token = await makeToken(userId, role, ttl);
		const result = await authMiddleware(reqWithAuth("/api/v1/threads", `Bearer ${token}`), env);
		expect(result).not.toBeInstanceOf(Response);
		expect((result as { user: { userId: number; role: number } }).user).toEqual({ userId, role });
	});
});

describe("moderationMiddleware", () => {
	const modPath = "/api/v1/moderation/threads/1/sticky";

	it.each<
		[
			string,
			DbUser,
			() => Promise<string | undefined>,
			number,
			{ code?: string; flatPayload?: boolean },
		]
	>([
		["missing Authorization header", { role: 1, status: 0 }, async () => undefined, 401, {}],
		[
			"expired token",
			{ role: 1, status: 0 },
			async () => `Bearer ${await makeToken(1, 1, -3600)}`,
			401,
			{},
		],
		[
			"regular user (role 0)",
			{ role: 0, status: 0 },
			async () => `Bearer ${await makeToken(1, 0)}`,
			403,
			{ code: "FORBIDDEN_MOD_ONLY" },
		],
		["user not found in DB", null, async () => `Bearer ${await makeToken(999, 1)}`, 404, {}],
		[
			"banned user (status != 0)",
			{ role: 1, status: 1 },
			async () => `Bearer ${await makeToken(1, 1)}`,
			403,
			{},
		],
		[
			"privilege escalation (JWT Admin, DB User)",
			{ role: 0, status: 0 },
			async () => `Bearer ${await makeToken(1, 1)}`,
			403,
			{},
		],
		[
			"regular User with unverified email (role wins over email gate)",
			{ role: 0, status: 0, email_verified_at: 0 },
			async () => `Bearer ${await makeToken(11, 0)}`,
			403,
			{ code: "FORBIDDEN_MOD_ONLY" },
		],
		[
			"Mod with unverified email (§5.4 flat payload)",
			{ role: 3, status: 0, email_verified_at: 0 },
			async () => `Bearer ${await makeToken(12, 3)}`,
			403,
			{ flatPayload: true },
		],
		[
			"Admin with unverified email (§5.4 flat payload)",
			{ role: 1, status: 0, email_verified_at: 0 },
			async () => `Bearer ${await makeToken(13, 1)}`,
			403,
			{ flatPayload: true },
		],
		[
			"banned Mod with unverified email (banned wins over email gate)",
			{ role: 3, status: -1, email_verified_at: 0 },
			async () => `Bearer ${await makeToken(14, 3)}`,
			403,
			{ code: "USER_BANNED" },
		],
	])("rejects %s", async (_name, dbUser, getHeader, status, check) => {
		const result = await moderationMiddleware(
			reqWithAuth(modPath, await getHeader()),
			makeDbEnv(dbUser),
		);
		expect(result).toBeInstanceOf(Response);
		const res = result as Response;
		expect(res.status).toBe(status);
		if (check.flatPayload) {
			expect(await res.json()).toEqual(EMAIL_NOT_VERIFIED_PAYLOAD);
		} else if (check.code) {
			expect(((await res.json()) as { error: { code: string } }).error.code).toBe(check.code);
		}
	});

	it.each<[string, number, number]>([
		["Admin (role 1)", 1, 1],
		["SuperMod (role 2)", 2, 2],
		["Mod (role 3)", 3, 3],
		["verified Mod", 15, 3],
	])("allows %s", async (_name, userId, role) => {
		const env = makeDbEnv({ role, status: 0, email_verified_at: 1700000000 });
		const token = await makeToken(userId, role);
		const result = await moderationMiddleware(reqWithAuth(modPath, `Bearer ${token}`), env);
		expect(result).not.toBeInstanceOf(Response);
		expect((result as { user: { role: number } }).user.role).toBe(role);
	});
});

describe("optionalAuth", () => {
	const env = makeEnv();

	it.each<[string, () => Promise<string | undefined>]>([
		["missing Authorization header", async () => undefined],
		["non-Bearer header", async () => "Basic abc"],
		["expired token", async () => `Bearer ${await makeToken(1, 0, -3600)}`],
		["invalid token", async () => "Bearer invalid.token.here"],
	])("returns null for %s", async (_name, getHeader) => {
		expect(await optionalAuth(reqWithAuth("/api/v1/threads", await getHeader()), env)).toBeNull();
	});

	it("returns user for valid token", async () => {
		const token = await makeToken(42, 2);
		expect(await optionalAuth(reqWithAuth("/api/v1/threads", `Bearer ${token}`), env)).toEqual({
			userId: 42,
			role: 2,
		});
	});
});

describe("optionalAuthVerified", () => {
	it.each<[string, DbUser, () => Promise<string | undefined>]>([
		["missing Authorization header", { role: 0, status: 0 }, async () => undefined],
		["expired token", { role: 0, status: 0 }, async () => `Bearer ${await makeToken(1, 0, -3600)}`],
		["user not found in DB", null, async () => `Bearer ${await makeToken(999, 0)}`],
		["banned user", { role: 1, status: -1 }, async () => `Bearer ${await makeToken(1, 1)}`],
		["invalid token", { role: 0, status: 0 }, async () => "Bearer bad.token"],
	])("returns null for %s", async (_name, dbUser, getHeader) => {
		expect(
			await optionalAuthVerified(
				reqWithAuth("/api/v1/threads", await getHeader()),
				makeDbEnv(dbUser),
			),
		).toBeNull();
	});

	it("returns user with DB-verified role (DB role wins over JWT)", async () => {
		const token = await makeToken(1, 0);
		expect(
			await optionalAuthVerified(
				reqWithAuth("/api/v1/threads", `Bearer ${token}`),
				makeDbEnv({ role: 2, status: 0 }),
			),
		).toEqual({ userId: 1, role: 2 });
	});
});

describe("authMiddlewareVerified", () => {
	it.each<[string, DbUser, () => Promise<string | undefined>, number]>([
		["missing auth header", { role: 0, status: 0 }, async () => undefined, 401],
		[
			"expired token",
			{ role: 0, status: 0 },
			async () => `Bearer ${await makeToken(1, 0, -3600)}`,
			401,
		],
		["invalid token", { role: 0, status: 0 }, async () => "Bearer invalid.token", 401],
		["user not found in DB", null, async () => `Bearer ${await makeToken(999, 0)}`, 404],
		["banned user", { role: 1, status: -1 }, async () => `Bearer ${await makeToken(1, 1)}`, 403],
	])("returns %i for %s", async (_name, dbUser, getHeader, status) => {
		const result = await authMiddlewareVerified(
			reqWithAuth("/api/v1/me/posts", await getHeader()),
			makeDbEnv(dbUser),
		);
		expect(result).toBeInstanceOf(Response);
		expect((result as Response).status).toBe(status);
	});

	it("returns user with DB-verified role for valid token", async () => {
		const token = await makeToken(5, 0);
		const result = await authMiddlewareVerified(
			reqWithAuth("/api/v1/me/posts", `Bearer ${token}`),
			makeDbEnv({ role: 2, status: 0 }),
		);
		expect(result).not.toBeInstanceOf(Response);
		expect((result as { user: { userId: number; role: number } }).user).toEqual({
			userId: 5,
			role: 2,
		});
	});
});

describe("requireVerifiedEmail", () => {
	it.each<
		[
			string,
			DbUser,
			() => Promise<string | undefined>,
			number,
			{ code?: string; flatPayload?: boolean },
		]
	>([
		[
			"missing auth header",
			{ role: 0, status: 0, email_verified_at: 1700000000 },
			async () => undefined,
			401,
			{},
		],
		[
			"invalid token",
			{ role: 0, status: 0, email_verified_at: 1700000000 },
			async () => "Bearer not-a-real-jwt",
			401,
			{ code: "INVALID_TOKEN" },
		],
		[
			"expired token",
			{ role: 0, status: 0, email_verified_at: 1700000000 },
			async () => `Bearer ${await makeToken(1, 0, -3600)}`,
			401,
			{ code: "TOKEN_EXPIRED" },
		],
		[
			"user not found in DB",
			null,
			async () => `Bearer ${await makeToken(999, 0)}`,
			404,
			{ code: "USER_NOT_FOUND" },
		],
		[
			"email_verified_at=0 (§5.4 flat payload)",
			{ role: 0, status: 0, email_verified_at: 0 },
			async () => `Bearer ${await makeToken(7, 0)}`,
			403,
			{ flatPayload: true },
		],
		[
			"negative email_verified_at (§5.4 flat payload)",
			{ role: 0, status: 0, email_verified_at: -1 },
			async () => `Bearer ${await makeToken(10, 0)}`,
			403,
			{ flatPayload: true },
		],
		[
			"banned + unverified (banned precedence)",
			{ role: 0, status: -1, email_verified_at: 0 },
			async () => `Bearer ${await makeToken(8, 0)}`,
			403,
			{ code: "USER_BANNED" },
		],
		[
			"banned + verified",
			{ role: 0, status: -1, email_verified_at: 1700000000 },
			async () => `Bearer ${await makeToken(9, 0)}`,
			403,
			{ code: "USER_BANNED" },
		],
	])("rejects %s", async (_name, dbUser, getHeader, status, check) => {
		const result = await requireVerifiedEmail(
			reqWithAuth("/api/v1/posts", await getHeader()),
			makeDbEnv(dbUser),
		);
		expect(result).toBeInstanceOf(Response);
		const res = result as Response;
		expect(res.status).toBe(status);
		if (check.flatPayload) {
			expect(await res.json()).toEqual(EMAIL_NOT_VERIFIED_PAYLOAD);
		} else if (check.code) {
			expect(((await res.json()) as { error: { code: string } }).error.code).toBe(check.code);
		}
	});

	it("passes for verified non-banned user with DB role overriding JWT role", async () => {
		const token = await makeToken(5, 0);
		const result = await requireVerifiedEmail(
			reqWithAuth("/api/v1/posts", `Bearer ${token}`),
			makeDbEnv({ role: 2, status: 0, email_verified_at: 1700000000 }),
		);
		expect(result).not.toBeInstanceOf(Response);
		expect((result as { user: { userId: number; role: number } }).user).toEqual({
			userId: 5,
			role: 2,
		});
	});
});
