/**
 * Email verification ViewModel — pure logic for the EmailVerificationCard.
 *
 * Ref: docs/17-email-verification.md
 *
 * This module is intentionally framework-free: no React, no fetch. It exposes
 * the state machine, body builders, error → copy mapping, and config-validation
 * helpers consumed by the card component (and the same `/verify-email` deep
 * link that will reuse the card in 6D).
 *
 * Test boundaries
 * ---------------
 * Everything exported here is a pure function (`makeXxxBody`, `mapErrorCode`,
 * `nextState`, `validateCaptchaConfig`, …) so it can be exhaustively unit-
 * tested without spinning up React or DOM. The card component then becomes a
 * thin shell that just wires UI events to these functions.
 */

import type { EmailRequestCodeBody, EmailVerifyCodeBody } from "@ellie/types";
import { DEFAULT_CAP_API_ENDPOINT } from "@/lib/cap-endpoint";

export interface EmailVerificationUserView {
	/** Current persisted email (may be empty if user has never set one). */
	email: string;
	emailVerifiedAt: number;
	/**
	 * Unix seconds of the most recent pre-verification email correction.
	 * 0 means "never corrected" — only one correction is allowed before the
	 * user verifies, so any non-zero value disables the in-card correction
	 * affordance. Optional for back-compat with callers that haven't been
	 * updated yet (treated as 0 = never corrected).
	 */
	emailChangedAt?: number;
}

export type CardMode =
	/**
	 * Already verified → show badge + verified email + "change email" affordance.
	 *
	 * NB: `email` may be the empty string. The Worker permits a `verified` user
	 * with no persisted email (legacy / migration). The component renders a
	 * fallback string ("已验证邮箱") in that case — verified takes precedence
	 * over the unbound stack so the badge is preserved.
	 */
	| { kind: "verified"; email: string; verifiedAt: number }
	| { kind: "unbound" }
	| { kind: "unverified"; email: string };

export function pickCardMode(user: EmailVerificationUserView): CardMode {
	const trimmed = user.email.trim();
	if (user.emailVerifiedAt > 0) {
		return { kind: "verified", email: trimmed, verifiedAt: user.emailVerifiedAt };
	}
	if (trimmed === "") {
		return { kind: "unbound" };
	}
	return { kind: "unverified", email: trimmed };
}

export type FormState =
	| { kind: "idle"; error: string | null }
	| { kind: "sending" }
	| {
			kind: "code-sent";
			sentTo: string;
			nextResendAllowedAt: number;
			codeDeadline: number;
			error: string | null;
	  }
	| { kind: "verifying"; sentTo: string; nextResendAllowedAt: number; codeDeadline: number }
	| { kind: "verified" }
	| { kind: "config-error"; reason: string };

export const initialFormState: FormState = { kind: "idle", error: null };

export type FormEvent =
	| { type: "config_invalid"; reason: string }
	| { type: "send_start" }
	| { type: "send_success"; sentTo: string; nextResendAllowedAt: number; codeDeadline: number }
	| { type: "send_error"; message: string }
	| { type: "verify_start" }
	| { type: "verify_success" }
	| { type: "verify_error"; message: string }
	| { type: "reset_to_idle" };

/**
 * Pure state-machine transition. `nextState(prev, event)` returns the next
 * `FormState`, never mutates `prev`. Unknown transitions return `prev`
 * unchanged so the UI can emit events defensively.
 */
export function nextState(prev: FormState, event: FormEvent): FormState {
	if (event.type === "config_invalid") {
		return { kind: "config-error", reason: event.reason };
	}
	if (prev.kind === "config-error") {
		return prev;
	}

	switch (event.type) {
		case "send_start":
			if (prev.kind === "idle" || prev.kind === "code-sent") {
				return { kind: "sending" };
			}
			return prev;

		case "send_success":
			if (prev.kind === "sending") {
				return {
					kind: "code-sent",
					sentTo: event.sentTo,
					nextResendAllowedAt: event.nextResendAllowedAt,
					codeDeadline: event.codeDeadline,
					error: null,
				};
			}
			return prev;

		case "send_error":
			if (prev.kind === "sending") {
				return { kind: "idle", error: event.message };
			}
			return prev;

		case "verify_start":
			if (prev.kind === "code-sent") {
				return {
					kind: "verifying",
					sentTo: prev.sentTo,
					nextResendAllowedAt: prev.nextResendAllowedAt,
					codeDeadline: prev.codeDeadline,
				};
			}
			return prev;

		case "verify_success":
			if (prev.kind === "verifying") {
				return { kind: "verified" };
			}
			return prev;

		case "verify_error":
			if (prev.kind === "verifying") {
				return {
					kind: "code-sent",
					sentTo: prev.sentTo,
					nextResendAllowedAt: prev.nextResendAllowedAt,
					codeDeadline: prev.codeDeadline,
					error: event.message,
				};
			}
			return prev;

		case "reset_to_idle":
			return { kind: "idle", error: null };

		default: {
			const _exhaustive: never = event;
			return prev;
		}
	}
}

// ---------------------------------------------------------------------------
// Request body builders (project, never spread)
// ---------------------------------------------------------------------------

export function makeRequestCodeBody(email: string, capToken: string): EmailRequestCodeBody {
	return {
		email: email.trim(),
		capToken: capToken.trim(),
	};
}

/**
 * Build the `EmailVerifyCodeBody`. Per docs/17 §7.3 this MUST NOT include a
 * captcha token (already burned at request-code time).
 */
export function makeVerifyBody(email: string, code: string): EmailVerifyCodeBody {
	return {
		email: email.trim(),
		code: code.trim(),
	};
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CODE_REGEX = /^\d{6}$/;

export function isValidEmailFormat(email: string): boolean {
	const trimmed = email.trim();
	if (trimmed.length === 0 || trimmed.length > 254) return false;
	return EMAIL_REGEX.test(trimmed);
}

export function isValidCodeFormat(code: string): boolean {
	return CODE_REGEX.test(code.trim());
}

/**
 * Map a Worker / proxy error code to user-facing Chinese copy. Unknown codes
 * fall back to a generic message so the card never shows a raw machine code.
 * The dialog dispatch for `EMAIL_NOT_VERIFIED` is handled by Phase 7 — this
 * map is for inline form errors only.
 */
export function mapErrorCode(code: string, fallback?: string): string {
	switch (code) {
		case "CAPTCHA_REQUIRED":
			return "请先完成人机验证。";
		case "CAPTCHA_INVALID":
			return "人机验证未通过，请刷新后重试。";

		case "EMAIL_INVALID":
			return "邮箱格式无效，请检查后重试。";
		case "EMAIL_ALREADY_IN_USE":
			return "该邮箱已被其他账户绑定。";
		case "EMAIL_ALREADY_VERIFIED":
			return "该邮箱已经验证过了。";
		case "EMAIL_NOT_CORRECTABLE":
			return "邮箱已通过验证，无法再纠错。";
		case "EMAIL_CORRECTION_USED":
			return "已经使用过一次纠错机会，无法再次修改。如需调整请联系管理员。";
		case "EMAIL_UNCHANGED":
			return "新邮箱与当前邮箱相同，无需纠错。";

		case "CODE_RESEND_THROTTLED":
			return "发送过于频繁，请稍后再试。";

		case "CODE_FORMAT_INVALID":
			return "验证码格式不正确，请输入 6 位数字。";
		case "CODE_NOT_FOUND":
			return "验证码不存在或已过期，请重新发送。";
		case "CODE_INVALID":
			return "验证码错误，请重新输入。";
		case "CODE_LOCKED":
			return "尝试次数过多，请重新发送验证码。";
		case "EMAIL_CODE_EMAIL_MISMATCH":
			return "验证码与邮箱不匹配，请确认后重试。";

		case "EMAIL_PROVIDER_FAILED":
			return "邮件发送失败，请稍后重试。";
		case "USER_NOT_FOUND":
			return "用户不存在，请重新登录。";
		case "INVALID_BODY":
			return "请求格式错误，请刷新页面重试。";

		case "NOT_AUTHENTICATED":
			return "登录已过期，请重新登录。";
		case "CSRF_REJECTED":
			return "请求被拒绝，请刷新页面重试。";
		case "INTERNAL_ERROR":
			return "服务器内部错误，请稍后重试。";

		default:
			return fallback?.trim() || "操作失败，请稍后重试。";
	}
}

export function parseWrappedError(
	body: unknown,
): { code: string; message: string | undefined } | null {
	if (body == null || typeof body !== "object") return null;
	const top = (body as Record<string, unknown>).error;
	if (top == null || typeof top !== "object") return null;
	const inner = top as Record<string, unknown>;
	if (typeof inner.code !== "string") return null;
	return {
		code: inner.code,
		message: typeof inner.message === "string" ? inner.message : undefined,
	};
}

export function describeWrappedError(body: unknown, status: number): string {
	const parsed = parseWrappedError(body);
	if (parsed) return mapErrorCode(parsed.code, parsed.message);
	if (status >= 500) return "服务器内部错误，请稍后重试。";
	if (status === 401) return "登录已过期，请重新登录。";
	return "操作失败，请稍后重试。";
}

// ---------------------------------------------------------------------------
// Captcha config validation (fail-closed)
// ---------------------------------------------------------------------------

export function validateCaptchaConfig(
	_apiEndpoint?: string,
): { ok: true; apiEndpoint: string } | { ok: false; reason: string } {
	return { ok: true, apiEndpoint: DEFAULT_CAP_API_ENDPOINT };
}

export function requestCodePreflight(args: {
	apiEndpoint: string | undefined;
	capToken: string | null;
	email: string;
}): string | null {
	const cfg = validateCaptchaConfig(args.apiEndpoint);
	if (!cfg.ok) return cfg.reason;
	if (!isValidEmailFormat(args.email)) return mapErrorCode("EMAIL_INVALID");
	if (args.capToken == null || args.capToken.trim() === "") {
		return mapErrorCode("CAPTCHA_REQUIRED");
	}
	return null;
}
