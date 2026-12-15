import { confirmedBatch, confirmedRun } from "./d1-write";
import type { Env } from "./env";

export const CODE_TTL_SECONDS = 900;
export const RESEND_THROTTLE_SECONDS = 60;
export const MAX_ATTEMPTS = 5;
export const SEND_LOCK_TTL_SECONDS = 60;

export interface EmailCodeInput {
	userId: number;
	codeHmac: string;
	pendingEmail: string;
	pendingEmailNormalized: string;
	expiresAt: number;
	lastSentAt: number;
}

export type VerifyEmailCodeResult =
	| { status: "matched"; pendingEmail: string; pendingEmailNormalized: string }
	| { status: "invalid"; attemptsRemaining: number }
	| { status: "locked" }
	| { status: "mismatch" }
	| { status: "not_found" };

export function generateCode(): string {
	// Rejection sampling on Uint32 avoids modulo bias over 10^6.
	const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
	const buf = new Uint32Array(1);
	let n: number;
	while (true) {
		crypto.getRandomValues(buf);
		n = buf[0];
		if (n < limit) break;
	}
	return String(n % 1_000_000).padStart(6, "0");
}

export async function computeCodeHmac(
	hmacKey: string,
	userId: number,
	emailNormalized: string,
	code: string,
): Promise<string> {
	const enc = new TextEncoder();
	const key = await crypto.subtle.importKey(
		"raw",
		enc.encode(hmacKey),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	const sig = await crypto.subtle.sign(
		"HMAC",
		key,
		enc.encode(`${userId}:${emailNormalized}:${code}`),
	);
	return bytesToHex(new Uint8Array(sig));
}

export function maskEmail(email: string): string {
	const at = email.lastIndexOf("@");
	if (at <= 0) return "***";
	const local = email.slice(0, at);
	const domain = email.slice(at + 1);
	const head = local.slice(0, 1);
	return `${head}***@${domain}`;
}

export function isValidEmail(email: string): boolean {
	if (!email || email.length > 254) return false;
	return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function normalizeEmail(email: string): string {
	return email.trim().toLowerCase();
}

export async function getLastEmailCodeSentAt(env: Env, userId: number): Promise<number | null> {
	const row = await env.DB.prepare(
		"SELECT last_sent_at FROM email_verification_codes WHERE user_id = ?",
	)
		.bind(userId)
		.first<{ last_sent_at: number }>();
	return row ? row.last_sent_at : null;
}

export async function acquireEmailSendLock(
	env: Env,
	userId: number,
	now: number,
): Promise<boolean> {
	const row = await env.DB.prepare(
		`INSERT INTO email_verification_send_locks (user_id, expires_at)
		 VALUES (?, ?)
		 ON CONFLICT(user_id) DO UPDATE SET expires_at = excluded.expires_at
		 WHERE email_verification_send_locks.expires_at <= ?
		 RETURNING user_id`,
	)
		.bind(userId, now + SEND_LOCK_TTL_SECONDS, now)
		.first<{ user_id: number }>();
	return row !== null;
}

export async function releaseEmailSendLock(env: Env, userId: number): Promise<void> {
	await confirmedRun(
		env.DB.prepare("DELETE FROM email_verification_send_locks WHERE user_id = ?").bind(userId),
	);
}

export async function saveEmailVerificationCodeAndReleaseLock(
	env: Env,
	input: EmailCodeInput,
): Promise<void> {
	await confirmedBatch(env, [
		env.DB.prepare(
			`INSERT INTO email_verification_codes (
			   user_id, code_hmac, pending_email, pending_email_normalized,
			   attempts, expires_at, last_sent_at, locked_at, consumed_at
			 ) VALUES (?, ?, ?, ?, 0, ?, ?, NULL, NULL)
			 ON CONFLICT(user_id) DO UPDATE SET
			   code_hmac = excluded.code_hmac,
			   pending_email = excluded.pending_email,
			   pending_email_normalized = excluded.pending_email_normalized,
			   attempts = 0,
			   expires_at = excluded.expires_at,
			   last_sent_at = excluded.last_sent_at,
			   locked_at = NULL,
			   consumed_at = NULL`,
		).bind(
			input.userId,
			input.codeHmac,
			input.pendingEmail,
			input.pendingEmailNormalized,
			input.expiresAt,
			input.lastSentAt,
		),
		env.DB.prepare("DELETE FROM email_verification_send_locks WHERE user_id = ?").bind(
			input.userId,
		),
	]);
}

export async function clearEmailVerificationState(env: Env, userId: number): Promise<void> {
	await confirmedBatch(env, [
		env.DB.prepare("DELETE FROM email_verification_codes WHERE user_id = ?").bind(userId),
		env.DB.prepare("DELETE FROM email_verification_send_locks WHERE user_id = ?").bind(userId),
	]);
}

export async function verifyAndConsumeEmailCode(
	env: Env,
	userId: number,
	submittedEmailNormalized: string,
	submittedHmac: string,
	now: number,
): Promise<VerifyEmailCodeResult> {
	const matched = await env.DB.prepare(
		`UPDATE email_verification_codes
		 SET consumed_at = ?
		 WHERE user_id = ?
		   AND pending_email_normalized = ?
		   AND code_hmac = ?
		   AND consumed_at IS NULL
		   AND locked_at IS NULL
		   AND attempts < ?
		   AND expires_at > ?
		 RETURNING pending_email, pending_email_normalized`,
	)
		.bind(now, userId, submittedEmailNormalized, submittedHmac, MAX_ATTEMPTS, now)
		.first<{ pending_email: string; pending_email_normalized: string }>();

	if (matched) {
		return {
			status: "matched",
			pendingEmail: matched.pending_email,
			pendingEmailNormalized: matched.pending_email_normalized,
		};
	}

	const failed = await env.DB.prepare(
		`UPDATE email_verification_codes
		 SET attempts = attempts + 1,
		     locked_at = CASE WHEN attempts + 1 >= ? THEN ? ELSE NULL END
		 WHERE user_id = ?
		   AND pending_email_normalized = ?
		   AND code_hmac != ?
		   AND consumed_at IS NULL
		   AND locked_at IS NULL
		   AND attempts < ?
		   AND expires_at > ?
		 RETURNING attempts, locked_at`,
	)
		.bind(MAX_ATTEMPTS, now, userId, submittedEmailNormalized, submittedHmac, MAX_ATTEMPTS, now)
		.first<{ attempts: number; locked_at: number | null }>();

	if (failed) {
		if (failed.locked_at !== null || failed.attempts >= MAX_ATTEMPTS) {
			return { status: "locked" };
		}
		return { status: "invalid", attemptsRemaining: MAX_ATTEMPTS - failed.attempts };
	}

	const existing = await env.DB.prepare(
		`SELECT pending_email_normalized, attempts, expires_at, locked_at, consumed_at
		 FROM email_verification_codes
		 WHERE user_id = ?`,
	)
		.bind(userId)
		.first<{
			pending_email_normalized: string;
			attempts: number;
			expires_at: number;
			locked_at: number | null;
			consumed_at: number | null;
		}>();

	if (!existing || existing.expires_at <= now || existing.consumed_at !== null) {
		return { status: "not_found" };
	}
	if (existing.pending_email_normalized !== submittedEmailNormalized) {
		return { status: "mismatch" };
	}
	if (existing.locked_at !== null || existing.attempts >= MAX_ATTEMPTS) {
		return { status: "locked" };
	}
	return { status: "not_found" };
}

export async function unconsumeEmailCode(
	env: Env,
	userId: number,
	consumedAt: number,
): Promise<void> {
	await confirmedRun(
		env.DB.prepare(
			"UPDATE email_verification_codes SET consumed_at = NULL WHERE user_id = ? AND consumed_at = ?",
		).bind(userId, consumedAt),
	);
}

export async function cleanupEmailVerificationState(
	env: Env,
	now = Math.floor(Date.now() / 1000),
): Promise<number> {
	const [codes, locks] = await confirmedBatch(env, [
		env.DB.prepare("DELETE FROM email_verification_codes WHERE expires_at <= ?").bind(now),
		env.DB.prepare("DELETE FROM email_verification_send_locks WHERE expires_at <= ?").bind(now),
	]);
	return Number(codes.meta.changes ?? 0) + Number(locks.meta.changes ?? 0);
}

function bytesToHex(bytes: Uint8Array): string {
	let s = "";
	for (let i = 0; i < bytes.length; i++) {
		s += bytes[i].toString(16).padStart(2, "0");
	}
	return s;
}
