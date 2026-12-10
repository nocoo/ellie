// JWT authentication middleware for Cloudflare Worker
import { UserRole } from "@ellie/types";
import type { Env } from "../lib/env";
import { isTokenExpired, verifyJwt } from "../lib/jwt";
import { emailNotVerifiedResponse, errorResponse } from "./error";

export interface JwtPayload {
	userId: number;
	role: number;
	exp: number;
}

export interface AuthUser {
	userId: number;
	role: number;
}

type TokenResult =
	| { ok: true; payload: JwtPayload }
	| { ok: false; code: "UNAUTHORIZED" | "TOKEN_EXPIRED" | "INVALID_TOKEN" };

async function verifyBearerToken(request: Request, env: Env): Promise<TokenResult> {
	const authHeader = request.headers.get("Authorization");
	if (!authHeader?.startsWith("Bearer ")) {
		return { ok: false, code: "UNAUTHORIZED" };
	}

	try {
		const payload = (await verifyJwt(authHeader.slice(7), env.JWT_SECRET)) as JwtPayload;
		if (isTokenExpired(payload)) {
			return { ok: false, code: "TOKEN_EXPIRED" };
		}
		return { ok: true, payload };
	} catch {
		return { ok: false, code: "INVALID_TOKEN" };
	}
}

interface DbAuthUser {
	role: number;
	status: number;
	email_verified_at?: number;
}

function loadDbAuthUser(env: Env, userId: number, includeEmail: boolean) {
	const sql = includeEmail
		? "SELECT role, status, email_verified_at FROM users WHERE id = ?"
		: "SELECT role, status FROM users WHERE id = ?";
	return env.DB.prepare(sql).bind(userId).first<DbAuthUser>();
}

async function verifyDbAuth(
	request: Request,
	env: Env,
	options: { requireEmail?: boolean; requireMod?: boolean } = {},
): Promise<{ user: AuthUser } | Response> {
	const tokenResult = await verifyBearerToken(request, env);
	if (!tokenResult.ok) return errorResponse(tokenResult.code, 401);

	const { userId } = tokenResult.payload;
	const includeEmail = Boolean(options.requireEmail);
	const dbUser = await loadDbAuthUser(env, userId, includeEmail);

	if (!dbUser) return errorResponse("USER_NOT_FOUND", 404);
	// Precedence: banned > role > email gate (docs/17 §5.4).
	if (dbUser.status !== 0) return errorResponse("USER_BANNED", 403);
	if (options.requireMod && dbUser.role === UserRole.User) {
		return errorResponse("FORBIDDEN_MOD_ONLY", 403);
	}
	if (includeEmail && (!dbUser.email_verified_at || dbUser.email_verified_at <= 0)) {
		return emailNotVerifiedResponse(request.headers.get("Origin") ?? undefined);
	}

	return { user: { userId, role: dbUser.role } };
}

export async function optionalAuth(request: Request, env: Env): Promise<AuthUser | null> {
	const tokenResult = await verifyBearerToken(request, env);
	if (!tokenResult.ok) return null;
	return { userId: tokenResult.payload.userId, role: tokenResult.payload.role };
}

export async function optionalAuthVerified(request: Request, env: Env): Promise<AuthUser | null> {
	const tokenResult = await verifyBearerToken(request, env);
	if (!tokenResult.ok) return null;
	try {
		const dbUser = await loadDbAuthUser(env, tokenResult.payload.userId, false);
		if (dbUser?.status !== 0) return null;
		return { userId: tokenResult.payload.userId, role: dbUser.role };
	} catch {
		return null;
	}
}

export async function authMiddleware(
	request: Request,
	env: Env,
): Promise<{ user: AuthUser } | Response> {
	const tokenResult = await verifyBearerToken(request, env);
	if (!tokenResult.ok) return errorResponse(tokenResult.code, 401);
	return { user: { userId: tokenResult.payload.userId, role: tokenResult.payload.role } };
}

export function authMiddlewareVerified(
	request: Request,
	env: Env,
): Promise<{ user: AuthUser } | Response> {
	return verifyDbAuth(request, env);
}

export function requireVerifiedEmail(
	request: Request,
	env: Env,
): Promise<{ user: AuthUser } | Response> {
	return verifyDbAuth(request, env, { requireEmail: true });
}

export function moderationMiddleware(
	request: Request,
	env: Env,
): Promise<{ user: AuthUser } | Response> {
	return verifyDbAuth(request, env, { requireEmail: true, requireMod: true });
}
