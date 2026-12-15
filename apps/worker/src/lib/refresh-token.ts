import { confirmedRun } from "./d1-write";
import type { Env } from "./env";

export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

function bytesToHex(bytes: Uint8Array): string {
	let out = "";
	for (let i = 0; i < bytes.length; i++) {
		out += bytes[i].toString(16).padStart(2, "0");
	}
	return out;
}

export function generateRefreshToken(): string {
	const bytes = new Uint8Array(32);
	crypto.getRandomValues(bytes);
	return bytesToHex(bytes);
}

export async function hashRefreshToken(token: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
	return bytesToHex(new Uint8Array(digest));
}

export async function issueRefreshToken(
	env: Env,
	userId: number,
	now = Math.floor(Date.now() / 1000),
): Promise<{ token: string; tokenHash: string; familyId: string; expiresAt: number }> {
	const token = generateRefreshToken();
	const tokenHash = await hashRefreshToken(token);
	const familyId = crypto.randomUUID();
	const expiresAt = now + REFRESH_TOKEN_TTL_SECONDS;

	await confirmedRun(
		env.DB.prepare(
			"INSERT INTO refresh_tokens (token_hash, family_id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
		).bind(tokenHash, familyId, userId, now, expiresAt),
	);

	return { token, tokenHash, familyId, expiresAt };
}

export async function issueRotatedRefreshToken(
	env: Env,
	parentTokenHash: string,
	familyId: string,
	userId: number,
	now = Math.floor(Date.now() / 1000),
): Promise<{ token: string; tokenHash: string; expiresAt: number } | null> {
	const token = generateRefreshToken();
	const tokenHash = await hashRefreshToken(token);
	const expiresAt = now + REFRESH_TOKEN_TTL_SECONDS;

	// Guard against concurrent replay that revoked the family between consume and issue.
	const result = await confirmedRun(
		env.DB.prepare(
			`INSERT INTO refresh_tokens (token_hash, family_id, user_id, created_at, expires_at)
			 SELECT ?, ?, ?, ?, ?
			 WHERE EXISTS (
			   SELECT 1 FROM refresh_tokens
			   WHERE token_hash = ? AND family_id = ? AND consumed_at IS NOT NULL AND revoked_at IS NULL
			 )`,
		).bind(tokenHash, familyId, userId, now, expiresAt, parentTokenHash, familyId),
	);

	if ((result.meta.changes ?? 0) !== 1) return null;
	return { token, tokenHash, expiresAt };
}

export type ConsumeRefreshResult =
	| { status: "consumed"; tokenHash: string; familyId: string; userId: number }
	| { status: "replayed"; familyId: string; userId: number }
	| { status: "invalid" };

export async function revokeRefreshTokenFamily(
	env: Env,
	familyId: string,
	now = Math.floor(Date.now() / 1000),
): Promise<number> {
	const result = await confirmedRun(
		env.DB.prepare(
			"UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, ?) WHERE family_id = ? AND revoked_at IS NULL",
		).bind(now, familyId),
	);
	return Number(result.meta.changes ?? 0);
}

export async function consumeRefreshToken(
	env: Env,
	token: string,
	now = Math.floor(Date.now() / 1000),
): Promise<ConsumeRefreshResult> {
	const tokenHash = await hashRefreshToken(token);

	const consumed = await env.DB.prepare(
		`UPDATE refresh_tokens
		 SET consumed_at = ?
		 WHERE token_hash = ?
		   AND consumed_at IS NULL
		   AND revoked_at IS NULL
		   AND expires_at > ?
		 RETURNING family_id, user_id`,
	)
		.bind(now, tokenHash, now)
		.first<{ family_id: string; user_id: number }>();

	if (consumed) {
		return {
			status: "consumed",
			tokenHash,
			familyId: consumed.family_id,
			userId: consumed.user_id,
		};
	}

	const existing = await env.DB.prepare(
		"SELECT family_id, user_id, consumed_at, revoked_at FROM refresh_tokens WHERE token_hash = ?",
	)
		.bind(tokenHash)
		.first<{
			family_id: string;
			user_id: number;
			consumed_at: number | null;
			revoked_at: number | null;
		}>();

	if (existing && (existing.consumed_at !== null || existing.revoked_at !== null)) {
		await revokeRefreshTokenFamily(env, existing.family_id, now);
		return {
			status: "replayed",
			familyId: existing.family_id,
			userId: existing.user_id,
		};
	}

	return { status: "invalid" };
}

export async function revokeRefreshTokenByValue(
	env: Env,
	token: string,
	now = Math.floor(Date.now() / 1000),
): Promise<number> {
	const tokenHash = await hashRefreshToken(token);
	const result = await confirmedRun(
		env.DB.prepare(
			`UPDATE refresh_tokens
			 SET revoked_at = COALESCE(revoked_at, ?)
			 WHERE family_id = (SELECT family_id FROM refresh_tokens WHERE token_hash = ?)
			   AND revoked_at IS NULL`,
		).bind(now, tokenHash),
	);
	return Number(result.meta.changes ?? 0);
}

export async function cleanupRefreshTokens(
	env: Env,
	now = Math.floor(Date.now() / 1000),
): Promise<number> {
	const result = await confirmedRun(
		env.DB.prepare("DELETE FROM refresh_tokens WHERE expires_at <= ?").bind(now),
	);
	return Number(result.meta.changes ?? 0);
}
