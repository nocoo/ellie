/**
 * Write-gate — unified preflight check for all write actions.
 *
 * Before opening any write dialog (new thread, reply, comment, message, report),
 * the UI calls `writeGatePreflight(emailVerifiedAt, action)` which:
 *   1. Checks email verification locally (fast sync path for known state)
 *   2. Calls GET /api/v1/posting-permission?action=X for content switches,
 *      registration days, avatar, etc.
 *   3. If blocked, dispatches a global dialog event so the user sees why
 *
 * The write-gate is a UX convenience — the server-side `withVerifiedEmail` +
 * `checkPostingPermission` guards remain the security boundary.
 *
 * Only concurrent requests are shared here. Worker owns the 60-second
 * snapshot deadline; retaining completed results would restart that deadline.
 */

import { apiClient } from "@/lib/api-client";

export type WriteGateAction = "thread" | "reply" | "comment" | "message" | "report" | "rating";

export interface PostingPermissionResult {
	allowed: boolean;
	reason?: string;
	code?: string;
}

export type WriteGateResult = { blocked: false } | { blocked: true; reason: string; code: string };

export interface WriteGateEventDetail {
	reason: string;
	code: string;
}

/**
 * Duck-typed ApiError check.
 *
 * We deliberately do NOT use `err instanceof ApiError` here. Under vitest
 * `isolate: false` (the monorepo's root `bun run test`), sibling test files
 * that mock `@/lib/api-client` with a local `class FakeApiError` can shift
 * the module-cache binding of `ApiError` between test runs in the same
 * worker — leaving `err instanceof ApiError` returning `false` for an error
 * that *is* an ApiError thrown by the real client. The structural check is
 * behaviour-equivalent because every error produced by `apiClient` carries
 * `code` + `message` + `status` fields by construction. See CI failure on
 * 9248ab73 / 58ca60c7 and the matching fix in `post-rating-{dialog,summary}`.
 */
function isApiErrorLike(err: unknown): err is { code?: string; message: string; status?: number } {
	return (
		typeof err === "object" &&
		err !== null &&
		"code" in err &&
		"message" in err &&
		typeof (err as { message: unknown }).message === "string"
	);
}

export const WRITE_GATE_EVENT = "ellie:write-blocked" as const;

export function dispatchWriteGate(detail: WriteGateEventDetail): boolean {
	if (typeof window === "undefined") return false;
	window.dispatchEvent(new CustomEvent<WriteGateEventDetail>(WRITE_GATE_EVENT, { detail }));
	return true;
}

export function codeToRedirect(code: string): string | undefined {
	switch (code) {
		case "EMAIL_NOT_VERIFIED":
			return "/verify-email";
		case "REQUIRE_AVATAR":
			return "/me#avatar";
		default:
			return undefined;
	}
}

export function codeToCtaLabel(code: string): string | undefined {
	switch (code) {
		case "EMAIL_NOT_VERIFIED":
			return "去验证邮箱";
		case "REQUIRE_AVATAR":
			return "去设置头像";
		default:
			return undefined;
	}
}

export type OnboardingStepStatus = "done" | "current" | "pending";

export interface OnboardingStep {
	label: string;
	status: OnboardingStepStatus;
}

export function getWriteGateOnboardingSteps(code: string): OnboardingStep[] {
	switch (code) {
		case "EMAIL_NOT_VERIFIED":
			return [
				{ label: "验证邮箱", status: "current" },
				{ label: "设置头像", status: "pending" },
				{ label: "注册满一天", status: "pending" },
			];
		case "REQUIRE_AVATAR":
			return [
				{ label: "验证邮箱", status: "done" },
				{ label: "设置头像", status: "current" },
				{ label: "注册满一天", status: "pending" },
			];
		case "MIN_REGISTRATION_DAYS":
			return [
				{ label: "验证邮箱", status: "done" },
				{ label: "设置头像", status: "done" },
				{ label: "注册满一天", status: "current" },
			];
		default:
			return [];
	}
}

let currentScope = "unresolved";
let settledScope = false;
const pending = new Map<string, { promise: Promise<WriteGateResult> }>();

export function setWriteGateScope(scope: string): void {
	if (scope === "loading") return;
	settledScope = true;
	if (scope === currentScope) return;
	currentScope = scope;
	invalidateWriteGateCache();
}

/**
 * Fence pending permission results — call after user takes an action
 * that could change their permission state (verified email, set avatar).
 * When `action` is specified, only that action's cache entry is cleared;
 * otherwise all entries are cleared.
 */
export function invalidateWriteGateCache(action?: WriteGateAction): void {
	if (action) {
		pending.delete(`${currentScope}:${action}`);
	} else {
		pending.clear();
	}
}

export async function checkWriteGate(
	emailVerifiedAt: number | null | undefined,
	action: WriteGateAction = "message",
): Promise<WriteGateResult> {
	// Fast path: if we know locally that email is unverified, don't bother
	// with the API call. This matches the preflightEmailVerifiedBlock semantics:
	// only block on exactly 0, never on null (unknown).
	if (emailVerifiedAt === 0) {
		return {
			blocked: true,
			reason: "请先验证邮箱后再进行操作",
			code: "EMAIL_NOT_VERIFIED",
		};
	}

	const initialScope = currentScope;
	const initialSettled = settledScope;
	const key = `${initialScope}:${action}`;
	const existing = pending.get(key);
	if (existing) return existing.promise;
	const task = { promise: Promise.resolve<WriteGateResult>({ blocked: false }) };
	pending.set(key, task);
	const changed = (): WriteGateResult => ({
		blocked: true,
		code: "SESSION_CHANGED",
		reason: "登录或权限状态已改变，请重试",
	});
	task.promise = (async (): Promise<WriteGateResult> => {
		try {
			const res = await apiClient.get<PostingPermissionResult>("/api/v1/posting-permission", {
				action,
			});
			const data = res.data;
			if (pending.get(key) !== task) {
				if (!initialSettled && settledScope) {
					return checkWriteGate(emailVerifiedAt, action);
				}
				return changed();
			}

			if (data.allowed) {
				return { blocked: false };
			}

			const result: WriteGateResult = {
				blocked: true,
				reason: data.reason ?? "您暂时无法操作",
				code: data.code ?? "POSTING_RESTRICTION",
			};
			return result;
		} catch (err) {
			if (pending.get(key) !== task) {
				if (!initialSettled && settledScope) {
					return checkWriteGate(emailVerifiedAt, action);
				}
				return changed();
			}
			if (isApiErrorLike(err)) {
				// If the API returns an auth error, don't cache — user may need
				// to re-login.
				return {
					blocked: true,
					reason: err.message || "请登录后再进行操作",
					code: err.code || "UNAUTHORIZED",
				};
			}
			// Network error — don't block, let the server-side guard handle it
			return { blocked: false };
		}
	})().finally(() => {
		if (pending.get(key) === task) pending.delete(key);
	});
	return task.promise;
}

export async function writeGatePreflight(
	emailVerifiedAt: number | null | undefined,
	action: WriteGateAction = "message",
): Promise<boolean> {
	const result = await checkWriteGate(emailVerifiedAt, action);
	if (!result.blocked) return false;

	dispatchWriteGate({ reason: result.reason, code: result.code });
	return true;
}
