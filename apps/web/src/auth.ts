import { headers } from "next/headers";
import type { Account, Session, User } from "next-auth";
import NextAuth from "next-auth";
import type { JWT } from "next-auth/jwt";
import Credentials from "next-auth/providers/credentials";

import { extractClientIp } from "@/lib/client-ip";

function getWorkerUrl(): string {
	return (process.env.WORKER_API_URL ?? "").replace(/\/+$/, "");
}

function getForumApiKey(): string {
	return process.env.FORUM_API_KEY ?? "";
}

/**
 * Get client IP from request headers.
 *
 * Delegates to {@link extractClientIp}. SECURITY: only `CF-Connecting-IP`
 * is trusted in production; inbound `X-Real-IP` is ignored to prevent
 * Key-A-signed rate-limit bypass (the Worker trusts X-Real-IP when it
 * comes from Key A/B).
 */
async function getClientIP(): Promise<string> {
	const h = await headers();
	return extractClientIp(h);
}

async function getClientUA(): Promise<string | undefined> {
	const h = await headers();
	return h.get("User-Agent") || undefined;
}

/**
 * Decode JWT payload to extract `exp` claim.
 * No cryptographic verification — we trust the token because we just
 * received it from our own Worker.
 */
export function decodeJwtExp(jwt: string | undefined | null): number {
	if (!jwt) return 0;
	try {
		const parts = jwt.split(".");
		if (parts.length !== 3) return 0;
		const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
		const payload = JSON.parse(atob(base64));
		return typeof payload.exp === "number" ? payload.exp : 0;
	} catch {
		return 0;
	}
}

export async function refreshWorkerToken(
	refreshToken: string | undefined | null,
): Promise<{ token: string; refreshToken: string } | null> {
	if (!refreshToken) return null;

	const workerUrl = getWorkerUrl();
	const apiKey = getForumApiKey();
	if (!workerUrl || !apiKey) return null;

	try {
		const res = await fetch(`${workerUrl}/api/v1/auth/refresh`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"X-API-Key": apiKey,
			},
			body: JSON.stringify({ refreshToken }),
		});

		if (!res.ok) return null;

		const body = (await res.json()) as {
			data?: { token?: string; refreshToken?: string };
		};
		if (!body.data?.token || !body.data?.refreshToken) return null;
		return { token: body.data.token, refreshToken: body.data.refreshToken };
	} catch {
		return null;
	}
}

export function jwtCallback({
	token,
	user,
	account,
}: {
	token: JWT;
	user?: User;
	account?: Account | null;
}): JWT | Promise<JWT> {
	if (account?.provider === "credentials" && user) {
		// Skip banned sentinel (signIn callback will reject)
		if (user.banned) return token;

		token.provider = "credentials";
		token.sub = user.id;
		token.name = user.name ?? undefined;
		token.workerJwt = user.workerJwt;
		token.workerRefreshToken = user.workerRefreshToken;
		token.workerJwtExp = decodeJwtExp(user.workerJwt);
		token.role = user.role;
		token.error = undefined;
		return token;
	}

	if (token.provider === "credentials" && token.workerJwtExp) {
		// Don't retry if already in error state
		if (token.error === "RefreshTokenExpired") return token;

		const now = Math.floor(Date.now() / 1000);
		const buffer = 5 * 60;
		if (now > token.workerJwtExp - buffer) {
			return (async () => {
				const refreshed = await refreshWorkerToken(token.workerRefreshToken);
				if (refreshed) {
					token.workerJwt = refreshed.token;
					token.workerRefreshToken = refreshed.refreshToken;
					token.workerJwtExp = decodeJwtExp(refreshed.token);
					token.error = undefined;
				} else {
					token.error = "RefreshTokenExpired";
				}
				return token;
			})();
		}
	}

	return token;
}

export function sessionCallback({ session, token }: { session: Session; token: JWT }): Session {
	session.user = {
		id: token.sub ?? "",
		name: token.name ?? "",
		provider: "credentials",
		role: token.role,
	};
	if (token.error) {
		session.error = token.error;
	}
	return session;
}

export function signInCallback({
	user,
	account,
}: {
	user: User;
	account?: Account | null;
}): boolean {
	if (account?.provider === "credentials" && user.banned) {
		return false;
	}
	return true;
}

export async function authorizeCredentials(
	credentials: { username?: string; password?: string },
	clientIP: string,
	clientUA?: string,
): Promise<User | null> {
	const workerUrl = getWorkerUrl();
	const apiKey = getForumApiKey();
	if (!workerUrl || !apiKey) return null;

	const headers: Record<string, string> = {
		"Content-Type": "application/json",
		"X-API-Key": apiKey,
		"X-Ellie-Client-IP": clientIP,
	};
	if (clientUA) {
		headers["X-Real-User-Agent"] = clientUA;
	}

	const res = await fetch(`${workerUrl}/api/v1/auth/login`, {
		method: "POST",
		headers,
		body: JSON.stringify({
			username: credentials.username,
			password: credentials.password,
		}),
	});

	if (!res.ok) {
		const body = await res.json().catch(() => ({}));
		const code = (body as Record<string, Record<string, unknown>>)?.error?.code;
		if (code === "USER_BANNED") {
			// Sentinel for signIn callback (§2.5)
			return { id: "banned", name: "", banned: true };
		}
		return null;
	}

	const { data } = (await res.json()) as {
		data: {
			token: string;
			refreshToken: string;
			user: { userId: number; username: string; role: number };
		};
	};

	return {
		id: String(data.user.userId),
		name: data.user.username,
		workerJwt: data.token,
		workerRefreshToken: data.refreshToken,
		role: data.user.role,
	};
}

export const { handlers, auth, signIn, signOut } = NextAuth(async () => ({
	trustHost: true,
	providers: [
		Credentials({
			credentials: {
				username: { label: "Username", type: "text" },
				password: { label: "Password", type: "password" },
			},
			async authorize(credentials) {
				const clientIP = await getClientIP();
				const clientUA = await getClientUA();
				return authorizeCredentials(
					{
						username: credentials.username as string | undefined,
						password: credentials.password as string | undefined,
					},
					clientIP,
					clientUA,
				);
			},
		}),
	],
	session: {
		strategy: "jwt" as const,
		maxAge: 30 * 24 * 60 * 60,
	},
	callbacks: {
		signIn: signInCallback,
		jwt: jwtCallback,
		session: sessionCallback,
	},
	pages: {
		signIn: "/login",
		error: "/login",
	},
}));
