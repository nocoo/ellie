import type { Account, Session, User } from "next-auth";
import type { JWT } from "next-auth/jwt";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next-auth", () => ({
	default: () => ({ handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }),
}));
vi.mock("next-auth/providers/credentials", () => ({
	default: vi.fn(),
}));
vi.mock("next/headers", () => ({
	headers: vi.fn(),
}));

import {
	authorizeCredentials,
	decodeJwtExp,
	jwtCallback,
	refreshWorkerToken,
	sessionCallback,
	signInCallback,
} from "@/auth";

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
const credAccount = { provider: "credentials" } as Account;

function makeJwt(exp: number): string {
	return `header.${btoa(JSON.stringify({ sub: "1", exp }))}.signature`;
}

function jsonRes(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

function baseCredToken(overrides: Partial<JWT> = {}): JWT {
	return {
		provider: "credentials",
		sub: "42",
		name: "user",
		workerJwt: "old-jwt",
		workerRefreshToken: "old-refresh",
		workerJwtExp: Math.floor(Date.now() / 1000) + 60,
		role: 0,
		...overrides,
	};
}

function setupWorkerEnv() {
	beforeEach(() => {
		process.env.WORKER_API_URL = "https://worker.example.com";
		process.env.FORUM_API_KEY = "test-api-key";
	});
	afterEach(() => {
		globalThis.fetch = originalFetch;
		process.env.WORKER_API_URL = originalEnv.WORKER_API_URL;
		process.env.FORUM_API_KEY = originalEnv.FORUM_API_KEY;
	});
}

describe("decodeJwtExp", () => {
	it("decodes standard base64 and base64url payloads", () => {
		const b64 = btoa(JSON.stringify({ sub: "1", exp: 1711900000 }));
		const b64url = b64.replace(/\+/g, "-").replace(/\//g, "_");
		expect(decodeJwtExp(`h.${b64}.s`)).toBe(1711900000);
		expect(decodeJwtExp(`h.${b64url}.s`)).toBe(1711900000);
	});

	it.each<string | null | undefined>([
		null,
		undefined,
		"",
		"only.two",
		"a.!!!invalid!!!.c",
		`h.${btoa(JSON.stringify({ sub: "1", iat: 100 }))}.s`,
		`h.${btoa(JSON.stringify({ exp: "not-a-number" }))}.s`,
	])("returns 0 for malformed/missing exp %j", (input) => {
		expect(decodeJwtExp(input)).toBe(0);
	});
});

describe("jwtCallback", () => {
	setupWorkerEnv();

	it("stores worker credentials on first login (and handles undefined name or banned user)", () => {
		const exp = Math.floor(Date.now() / 1000) + 3600;
		const jwtString = makeJwt(exp);
		const user: User = {
			id: "42",
			name: "forumuser",
			workerJwt: jwtString,
			workerRefreshToken: "refresh-abc",
			role: 0,
		};

		expect(jwtCallback({ token: {}, user, account: credAccount })).toEqual({
			provider: "credentials",
			sub: "42",
			name: "forumuser",
			workerJwt: jwtString,
			workerRefreshToken: "refresh-abc",
			workerJwtExp: exp,
			role: 0,
			error: undefined,
		});

		const nameless = jwtCallback({
			token: {},
			user: { id: "42", workerJwt: jwtString, workerRefreshToken: "refresh-abc", role: 0 },
			account: credAccount,
		}) as JWT;
		expect(nameless.name).toBeUndefined();
		expect(nameless.sub).toBe("42");

		const banned = jwtCallback({
			token: { sub: "old" },
			user: { id: "banned", name: "", banned: true },
			account: credAccount,
		});
		expect(banned).toEqual({ sub: "old" });
	});

	it.each<[string, { token: JWT; user?: User }]>([
		[
			"valid 24h expiry",
			{ token: baseCredToken({ workerJwtExp: Math.floor(Date.now() / 1000) + 86400 }) },
		],
		[
			"valid 10m expiry (>5m buffer)",
			{ token: baseCredToken({ workerJwtExp: Math.floor(Date.now() / 1000) + 600 }) },
		],
		[
			"already in error state",
			{
				token: baseCredToken({
					workerJwtExp: Math.floor(Date.now() / 1000) - 100,
					error: "RefreshTokenExpired",
				}),
			},
		],
		["missing workerJwtExp", { token: baseCredToken({ workerJwtExp: undefined }) }],
		[
			"user present without account",
			{
				token: baseCredToken({ workerJwtExp: Math.floor(Date.now() / 1000) + 86400 }),
				user: { id: "42", name: "user" },
			},
		],
		[
			"missing provider",
			{
				token: {
					workerJwt: "jwt",
					workerRefreshToken: "rt",
					workerJwtExp: Math.floor(Date.now() / 1000) + 86400,
				},
			},
		],
	])("returns synchronously unchanged when %s", (_label, input) => {
		const result = jwtCallback(input);
		expect(result).not.toBeInstanceOf(Promise);
		expect(result).toEqual(input.token);
	});

	it("refreshes token within 5-min buffer and preserves sub, name, role, provider", async () => {
		const newExp = Math.floor(Date.now() / 1000) + 7 * 24 * 3600;
		const newJwt = makeJwt(newExp);
		globalThis.fetch = vi.fn(async () =>
			jsonRes({ data: { token: newJwt, refreshToken: "refreshed-rt" } }),
		) as typeof fetch;

		const token = baseCredToken({
			sub: "99",
			name: "superuser",
			role: 2,
			workerJwtExp: Math.floor(Date.now() / 1000) + 120,
		});
		const pending = jwtCallback({ token });
		expect(pending).toBeInstanceOf(Promise);

		const resolved = (await pending) as JWT;
		expect(resolved).toMatchObject({
			provider: "credentials",
			sub: "99",
			name: "superuser",
			role: 2,
			workerJwt: newJwt,
			workerRefreshToken: "refreshed-rt",
			workerJwtExp: newExp,
			error: undefined,
		});
	});

	it.each<[string, Partial<JWT>, (() => Promise<Response>) | null]>([
		["non-200 response", {}, async () => new Response("{}", { status: 401 })],
		["incomplete data", {}, async () => jsonRes({ data: { token: "new-jwt" } })],
		[
			"network failure",
			{},
			async () => {
				throw new Error("Network error");
			},
		],
		["missing refreshToken", { workerRefreshToken: undefined }, null],
	])(
		"sets RefreshTokenExpired on %s while preserving original tokens",
		async (_label, overrides, mockFetch) => {
			if (mockFetch) globalThis.fetch = vi.fn(mockFetch) as typeof fetch;
			const token = baseCredToken(overrides);
			const pending = jwtCallback({ token });
			expect(pending).toBeInstanceOf(Promise);

			const resolved = (await pending) as JWT;
			expect(resolved.error).toBe("RefreshTokenExpired");
			expect(resolved.workerJwt).toBe(token.workerJwt);
			expect(resolved.workerRefreshToken).toBe(token.workerRefreshToken);
		},
	);
});

describe("sessionCallback & signInCallback", () => {
	it("exposes user fields without leaking workerJwt, propagates error, and defaults missing fields", () => {
		const session = () => ({ user: {} }) as unknown as Session;

		const ok = sessionCallback({
			session: session(),
			token: {
				provider: "credentials",
				sub: "42",
				name: "forumuser",
				role: 0,
				workerJwt: "secret",
			},
		});
		expect(ok.user).toEqual({ id: "42", name: "forumuser", provider: "credentials", role: 0 });
		expect((ok.user as Record<string, unknown>).workerJwt).toBeUndefined();
		expect(ok.error).toBeUndefined();

		const errored = sessionCallback({
			session: session(),
			token: {
				provider: "credentials",
				sub: "42",
				name: "forumuser",
				role: 0,
				error: "RefreshTokenExpired",
			},
		});
		expect(errored.error).toBe("RefreshTokenExpired");

		const sparse = sessionCallback({ session: session(), token: { provider: "credentials" } });
		expect(sparse.user).toMatchObject({ id: "", name: "", role: undefined });
	});

	it.each<[User, Account | undefined, boolean]>([
		[{ id: "banned", name: "", banned: true }, credAccount, false],
		[{ id: "42", name: "forumuser" }, credAccount, true],
		[{ id: "42", name: "user" }, undefined, true],
	])("signInCallback(%j) -> %s", (user, account, expected) => {
		expect(signInCallback({ user, account })).toBe(expected);
	});
});

describe("refreshWorkerToken", () => {
	setupWorkerEnv();

	it("returns new token pair, sends expected request, and strips trailing slashes", async () => {
		process.env.WORKER_API_URL = "https://worker.example.com///";
		const mockFetch = vi.fn(async () =>
			jsonRes({ data: { token: "new-jwt", refreshToken: "new-refresh" } }),
		);
		globalThis.fetch = mockFetch as typeof fetch;

		const res = await refreshWorkerToken("old-refresh-token");
		expect(res).toEqual({ token: "new-jwt", refreshToken: "new-refresh" });
		expect(mockFetch).toHaveBeenCalledTimes(1);

		const [url, options] = mockFetch.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe("https://worker.example.com/api/v1/auth/refresh");
		expect(options.method).toBe("POST");
		expect(options.headers).toEqual({
			"Content-Type": "application/json",
			"X-API-Key": "test-api-key",
		});
		expect(JSON.parse(options.body as string)).toEqual({ refreshToken: "old-refresh-token" });
	});

	it.each<
		[string, string | null | undefined, { url?: string; key?: string }, (() => Promise<Response>)?]
	>([
		["null token", null, {}],
		["undefined token", undefined, {}],
		["empty token", "", {}],
		["missing WORKER_API_URL", "tok", { url: undefined }],
		["missing FORUM_API_KEY", "tok", { key: undefined }],
		["non-200 status", "tok", {}, async () => new Response("{}", { status: 401 })],
		["missing data.token", "tok", {}, async () => jsonRes({ data: { refreshToken: "r" } })],
		["missing data.refreshToken", "tok", {}, async () => jsonRes({ data: { token: "t" } })],
		["missing data field", "tok", {}, async () => jsonRes({ error: "something" })],
		[
			"network error",
			"tok",
			{},
			async () => {
				throw new Error("Network error");
			},
		],
	])("returns null on %s", async (_label, token, env, mockFetch) => {
		if ("url" in env) {
			if (env.url === undefined) Reflect.deleteProperty(process.env, "WORKER_API_URL");
			else process.env.WORKER_API_URL = env.url;
		}
		if ("key" in env) {
			if (env.key === undefined) Reflect.deleteProperty(process.env, "FORUM_API_KEY");
			else process.env.FORUM_API_KEY = env.key;
		}
		if (mockFetch) globalThis.fetch = vi.fn(mockFetch) as typeof fetch;
		expect(await refreshWorkerToken(token)).toBeNull();
	});
});

describe("authorizeCredentials", () => {
	setupWorkerEnv();

	it("returns user object on 200 and sends X-Ellie-Client-IP and X-API-Key", async () => {
		const mockFetch = vi.fn(async () =>
			jsonRes({
				data: {
					token: "jwt-token",
					refreshToken: "refresh-token",
					user: { userId: 42, username: "testuser", role: 0 },
				},
			}),
		);
		globalThis.fetch = mockFetch as typeof fetch;

		const res = await authorizeCredentials({ username: "testuser", password: "pw" }, "10.0.0.5");
		expect(res).toEqual({
			id: "42",
			name: "testuser",
			workerJwt: "jwt-token",
			workerRefreshToken: "refresh-token",
			role: 0,
		});

		const [url, options] = mockFetch.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe("https://worker.example.com/api/v1/auth/login");
		expect(options.method).toBe("POST");
		expect(options.headers).toMatchObject({
			"X-Ellie-Client-IP": "10.0.0.5",
			"X-API-Key": "test-api-key",
			"Content-Type": "application/json",
		});
	});

	it("returns banned sentinel on 403 USER_BANNED", async () => {
		globalThis.fetch = vi.fn(async () =>
			jsonRes({ error: { code: "USER_BANNED" } }, 403),
		) as typeof fetch;
		expect(
			await authorizeCredentials({ username: "banneduser", password: "pass" }, "127.0.0.1"),
		).toEqual({ id: "banned", name: "", banned: true });
	});

	it.each<[string, { url?: string; key?: string }, (() => Promise<Response>)?]>([
		[
			"401 INVALID_CREDENTIALS",
			{},
			async () => jsonRes({ error: { code: "INVALID_CREDENTIALS" } }, 401),
		],
		["500 INTERNAL_ERROR", {}, async () => jsonRes({ error: { code: "INTERNAL_ERROR" } }, 500)],
		["401 non-JSON body", {}, async () => new Response("not json", { status: 401 })],
		["missing WORKER_API_URL", { url: "" }],
		["missing FORUM_API_KEY", { key: "" }],
	])("returns null on %s", async (_label, env, mockFetch) => {
		if ("url" in env) {
			if (env.url === undefined) Reflect.deleteProperty(process.env, "WORKER_API_URL");
			else process.env.WORKER_API_URL = env.url;
		}
		if ("key" in env) {
			if (env.key === undefined) Reflect.deleteProperty(process.env, "FORUM_API_KEY");
			else process.env.FORUM_API_KEY = env.key;
		}
		if (mockFetch) globalThis.fetch = vi.fn(mockFetch) as typeof fetch;
		expect(await authorizeCredentials({ username: "u", password: "p" }, "127.0.0.1")).toBeNull();
	});
});
