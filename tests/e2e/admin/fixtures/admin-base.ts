import { encode } from "@auth/core/jwt";
import { test as base } from "@playwright/test";

const SESSION_COOKIE_NAME = "authjs.session-token";
const DEFAULT_TEST_ADMIN_EMAIL = "e2e-admin@test.local";
const SESSION_MAX_AGE_S = 60 * 60;

export interface AdminTestFixtures {
	loginAsAdmin: (email?: string) => Promise<void>;
}

function readWhitelist(): Set<string> {
	return new Set(
		(process.env.ADMIN_EMAILS ?? "")
			.split(",")
			.map((e) => e.trim().toLowerCase())
			.filter(Boolean),
	);
}

function assertTestEnvironment(): { secret: string } {
	if (process.env.NODE_ENV !== "test") {
		throw new Error(
			`loginAsAdmin requires NODE_ENV=test, got "${process.env.NODE_ENV}". This fixture must never run in dev or prod.`,
		);
	}
	const secret = process.env.AUTH_SECRET;
	if (!secret) {
		throw new Error("loginAsAdmin requires AUTH_SECRET to be set (same value as the admin app).");
	}
	return { secret };
}

export const test = base.extend<AdminTestFixtures>({
	loginAsAdmin: async ({ context, baseURL }, use) => {
		const loginAsAdmin = async (emailArg?: string) => {
			const { secret } = assertTestEnvironment();

			const email = (emailArg ?? process.env.E2E_ADMIN_EMAIL ?? DEFAULT_TEST_ADMIN_EMAIL).trim();
			if (!emailArg) {
				const whitelist = readWhitelist();
				if (!whitelist.has(email.toLowerCase())) {
					throw new Error(
						`Default test admin email "${email}" is not in ADMIN_EMAILS. Add it to .env.test or pass an email explicitly.`,
					);
				}
			}

			const now = Math.floor(Date.now() / 1000);
			const token = await encode({
				secret,
				salt: SESSION_COOKIE_NAME,
				maxAge: SESSION_MAX_AGE_S,
				token: {
					sub: `e2e-${email}`,
					email,
					name: "E2E Admin",
					picture: undefined,
					iat: now,
					exp: now + SESSION_MAX_AGE_S,
					jti: `e2e-${now}-${Math.random().toString(36).slice(2, 10)}`,
				},
			});

			const cookieUrl = baseURL ?? "http://localhost:7032";
			await context.addCookies([
				{
					name: SESSION_COOKIE_NAME,
					value: token,
					url: cookieUrl,
					httpOnly: true,
					sameSite: "Lax",
					secure: false,
					expires: now + SESSION_MAX_AGE_S,
				},
			]);
		};
		await use(loginAsAdmin);
	},
});

export { expect } from "@playwright/test";
