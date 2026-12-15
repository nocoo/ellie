import type { EmailRequestCodeBody, EmailVerifyCodeBody } from "@ellie/types";
import { invalidateUserCaches } from "../lib/cache/invalidate";
import { readCapToken } from "../lib/cap";
import { requireCapToken } from "../lib/cap-gate";
import { sendDoveEmail } from "../lib/dove";
import {
	acquireEmailSendLock,
	CODE_TTL_SECONDS,
	clearEmailVerificationState,
	computeCodeHmac,
	generateCode,
	getLastEmailCodeSentAt,
	isValidEmail,
	maskEmail,
	normalizeEmail,
	RESEND_THROTTLE_SECONDS,
	releaseEmailSendLock,
	SEND_LOCK_TTL_SECONDS,
	saveEmailVerificationCodeAndReleaseLock,
	unconsumeEmailCode,
	verifyAndConsumeEmailCode,
} from "../lib/email-verify";
import { jsonResponse } from "../lib/response";
import { withAuthVerified } from "../lib/routeHelpers";
import { errorResponse } from "../middleware/error";

interface UserRow {
	email_verified_at: number;
	username: string;
}

function nowSeconds(): number {
	return Math.floor(Date.now() / 1000);
}

async function loadUser(env: { DB: D1Database }, userId: number): Promise<UserRow | null> {
	return env.DB.prepare("SELECT email_verified_at, username FROM users WHERE id = ?")
		.bind(userId)
		.first<UserRow>();
}

function isEmailUniqueViolation(err: unknown): boolean {
	const msg = err instanceof Error ? err.message : String(err);
	return /UNIQUE/i.test(msg) && /email_normalized/i.test(msg);
}

export const requestCode = withAuthVerified(async (request, env, user) => {
	const origin = request.headers.get("Origin") ?? undefined;

	if (!env.EMAIL_VERIFY_HMAC_KEY) {
		return errorResponse("INTERNAL_ERROR", 500, undefined, origin);
	}

	let body: Record<string, unknown>;
	try {
		body = (await request.json()) as Record<string, unknown>;
	} catch {
		return errorResponse("INVALID_BODY", 400, undefined, origin);
	}

	const reqBody = body as Partial<EmailRequestCodeBody>;

	const submittedEmail = typeof reqBody.email === "string" ? reqBody.email.trim() : "";
	if (!isValidEmail(submittedEmail)) {
		return errorResponse("EMAIL_INVALID", 400, undefined, origin);
	}
	const captchaError = await requireCapToken(env, readCapToken(body), origin);
	if (captchaError) return captchaError;
	const pendingEmailNormalized = normalizeEmail(submittedEmail);

	const dbUser = await loadUser(env, user.userId);
	if (!dbUser) {
		return errorResponse("USER_NOT_FOUND", 404, undefined, origin);
	}

	if (dbUser.email_verified_at > 0) {
		return errorResponse("EMAIL_ALREADY_VERIFIED", 403, undefined, origin);
	}

	const emailOwner = await env.DB.prepare(
		"SELECT id FROM users WHERE email_normalized = ? AND email_normalized != '' AND id != ? LIMIT 1",
	)
		.bind(pendingEmailNormalized, user.userId)
		.first<{ id: number }>();
	if (emailOwner) {
		return errorResponse("EMAIL_ALREADY_IN_USE", 409, undefined, origin);
	}

	const now = nowSeconds();
	const lastSentAt = await getLastEmailCodeSentAt(env, user.userId);
	if (lastSentAt !== null && now - lastSentAt < RESEND_THROTTLE_SECONDS) {
		return errorResponse(
			"CODE_RESEND_THROTTLED",
			429,
			{ next_resend_allowed_at: lastSentAt + RESEND_THROTTLE_SECONDS },
			origin,
		);
	}

	const acquired = await acquireEmailSendLock(env, user.userId, now);
	if (!acquired) {
		return errorResponse(
			"CODE_RESEND_THROTTLED",
			429,
			{ next_resend_allowed_at: now + SEND_LOCK_TTL_SECONDS },
			origin,
		);
	}

	const code = generateCode();
	const codeHmac = await computeCodeHmac(
		env.EMAIL_VERIFY_HMAC_KEY,
		user.userId,
		pendingEmailNormalized,
		code,
	);

	const sendResult = await sendDoveEmail(env, {
		to: submittedEmail,
		template: env.DOVE_TEMPLATE_SLUG || "verify-email",
		idempotencyKey: `${user.userId}:${codeHmac.slice(0, 16)}`,
		variables: {
			code,
		},
	});

	if (!sendResult.ok) {
		await releaseEmailSendLock(env, user.userId);
		console.warn(
			`[email-verify] dove send failed user=${user.userId} ` +
				`recipient=${maskEmail(pendingEmailNormalized)} ` +
				`upstream_code=${sendResult.code} status=${sendResult.status}`,
		);
		return errorResponse("EMAIL_PROVIDER_FAILED", 502, undefined, origin);
	}

	await saveEmailVerificationCodeAndReleaseLock(env, {
		userId: user.userId,
		codeHmac,
		pendingEmail: submittedEmail,
		pendingEmailNormalized,
		expiresAt: now + CODE_TTL_SECONDS,
		lastSentAt: now,
	});

	return jsonResponse(
		{
			sent_to: maskEmail(pendingEmailNormalized),
			expires_in: CODE_TTL_SECONDS,
			next_resend_allowed_at: now + RESEND_THROTTLE_SECONDS,
		},
		origin,
	);
});

export const verifyCode = withAuthVerified(async (request, env, user) => {
	const origin = request.headers.get("Origin") ?? undefined;

	if (!env.EMAIL_VERIFY_HMAC_KEY) {
		return errorResponse("INTERNAL_ERROR", 500, undefined, origin);
	}

	let body: Record<string, unknown>;
	try {
		body = (await request.json()) as Record<string, unknown>;
	} catch {
		return errorResponse("INVALID_BODY", 400, undefined, origin);
	}

	const verifyBody = body as Partial<EmailVerifyCodeBody>;

	const submittedEmail = typeof verifyBody.email === "string" ? verifyBody.email.trim() : "";
	if (!isValidEmail(submittedEmail)) {
		return errorResponse("EMAIL_INVALID", 400, undefined, origin);
	}
	const submittedEmailNormalized = normalizeEmail(submittedEmail);

	const submittedCode = typeof verifyBody.code === "string" ? verifyBody.code.trim() : "";
	if (!/^\d{6}$/.test(submittedCode)) {
		return errorResponse("CODE_FORMAT_INVALID", 400, undefined, origin);
	}

	const dbUser = await loadUser(env, user.userId);
	if (!dbUser) {
		return errorResponse("USER_NOT_FOUND", 404, undefined, origin);
	}

	if (dbUser.email_verified_at > 0) {
		return errorResponse("EMAIL_ALREADY_VERIFIED", 403, undefined, origin);
	}

	const now = nowSeconds();
	const submittedHmac = await computeCodeHmac(
		env.EMAIL_VERIFY_HMAC_KEY,
		user.userId,
		submittedEmailNormalized,
		submittedCode,
	);

	const outcome = await verifyAndConsumeEmailCode(
		env,
		user.userId,
		submittedEmailNormalized,
		submittedHmac,
		now,
	);

	if (outcome.status === "not_found") {
		return errorResponse("CODE_NOT_FOUND", 404, undefined, origin);
	}
	if (outcome.status === "mismatch") {
		return errorResponse("EMAIL_CODE_EMAIL_MISMATCH", 409, undefined, origin);
	}
	if (outcome.status === "locked") {
		return errorResponse("CODE_LOCKED", 403, undefined, origin);
	}
	if (outcome.status === "invalid") {
		return errorResponse(
			"CODE_INVALID",
			403,
			{ attempts_remaining: outcome.attemptsRemaining },
			origin,
		);
	}

	try {
		const result = await env.DB.prepare(
			"UPDATE users SET email = ?, email_normalized = ?, email_verified_at = ? WHERE id = ? AND email_verified_at = 0",
		)
			.bind(outcome.pendingEmail, outcome.pendingEmailNormalized, now, user.userId)
			.run();

		if (!result.success) throw new Error("Email change was not confirmed");

		const changes = (result.meta as { changes?: number } | undefined)?.changes ?? 0;
		if (changes === 0) {
			return errorResponse("EMAIL_ALREADY_VERIFIED", 403, undefined, origin);
		}
	} catch (err) {
		if (isEmailUniqueViolation(err)) {
			await unconsumeEmailCode(env, user.userId, now);
			return errorResponse("EMAIL_ALREADY_IN_USE", 409, undefined, origin);
		}
		throw err;
	}
	await invalidateUserCaches(env, user.userId);

	return jsonResponse({ verified: true, verified_at: now }, origin);
});

export const correctPendingEmail = withAuthVerified(async (request, env, user) => {
	const origin = request.headers.get("Origin") ?? undefined;

	let body: Record<string, unknown>;
	try {
		body = (await request.json()) as Record<string, unknown>;
	} catch {
		return errorResponse("INVALID_BODY", 400, undefined, origin);
	}

	const submittedEmail = typeof body.email === "string" ? body.email.trim() : "";
	if (!isValidEmail(submittedEmail)) {
		return errorResponse("EMAIL_INVALID", 400, undefined, origin);
	}
	const newEmailNormalized = normalizeEmail(submittedEmail);

	const row = await env.DB.prepare(
		"SELECT email_verified_at, email_changed_at, email_normalized FROM users WHERE id = ?",
	)
		.bind(user.userId)
		.first<{
			email_verified_at: number;
			email_changed_at: number;
			email_normalized: string;
		}>();
	if (!row) {
		return errorResponse("USER_NOT_FOUND", 404, undefined, origin);
	}
	if (row.email_verified_at > 0) {
		return errorResponse("EMAIL_NOT_CORRECTABLE", 403, undefined, origin);
	}
	if (row.email_changed_at > 0) {
		return errorResponse("EMAIL_CORRECTION_USED", 403, undefined, origin);
	}
	if (row.email_normalized === newEmailNormalized) {
		return errorResponse("EMAIL_UNCHANGED", 400, undefined, origin);
	}

	const owner = await env.DB.prepare(
		"SELECT id FROM users WHERE email_normalized = ? AND email_normalized != '' AND id != ? LIMIT 1",
	)
		.bind(newEmailNormalized, user.userId)
		.first<{ id: number }>();
	if (owner) {
		return errorResponse("EMAIL_ALREADY_IN_USE", 409, undefined, origin);
	}

	const now = nowSeconds();
	try {
		const result = await env.DB.prepare(
			"UPDATE users SET email = ?, email_normalized = ?, email_changed_at = ? WHERE id = ? AND email_verified_at = 0 AND email_changed_at = 0",
		)
			.bind(submittedEmail, newEmailNormalized, now, user.userId)
			.run();

		if (!result.success) throw new Error("Email change was not confirmed");
		const changes = (result.meta as { changes?: number } | undefined)?.changes ?? 0;
		if (changes === 0) {
			const fresh = await env.DB.prepare(
				"SELECT email_verified_at, email_changed_at FROM users WHERE id = ?",
			)
				.bind(user.userId)
				.first<{ email_verified_at: number; email_changed_at: number }>();
			if (!fresh) return errorResponse("USER_NOT_FOUND", 404, undefined, origin);
			if (fresh.email_verified_at > 0) {
				return errorResponse("EMAIL_NOT_CORRECTABLE", 403, undefined, origin);
			}
			return errorResponse("EMAIL_CORRECTION_USED", 403, undefined, origin);
		}
	} catch (err) {
		if (isEmailUniqueViolation(err)) {
			return errorResponse("EMAIL_ALREADY_IN_USE", 409, undefined, origin);
		}
		throw err;
	}

	await invalidateUserCaches(env, user.userId);
	await clearEmailVerificationState(env, user.userId);

	return jsonResponse(
		{
			email: maskEmail(newEmailNormalized),
			email_changed_at: now,
		},
		origin,
	);
});
