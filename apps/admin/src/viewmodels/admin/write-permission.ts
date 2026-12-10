import type { User } from "./users";

export interface WritePermissionSettings {
	allowNewThread: boolean;
	allowReply: boolean;
	postingRestrictionsEnabled: boolean;
	minRegistrationDays: number;
	requireAvatar: boolean;
}

export type CheckStatus = "pass" | "fail" | "skip" | "info";

export type CheckCode =
	| "STATUS_OK"
	| "STATUS_BANNED"
	| "STATUS_ARCHIVED"
	| "STATUS_TOMBSTONE"
	| "EMAIL_VERIFIED"
	| "EMAIL_NOT_VERIFIED"
	| "CONTENT_ALLOWED"
	| "CONTENT_DISABLED_BOTH"
	| "CONTENT_DISABLED_THREAD"
	| "CONTENT_DISABLED_REPLY"
	| "STAFF_BYPASS"
	| "POSTING_RESTRICTIONS_OFF"
	| "REG_DAYS_OK"
	| "REG_DAYS_TOO_SHORT"
	| "AVATAR_NOT_REQUIRED"
	| "AVATAR_PRESENT"
	| "AVATAR_MISSING";

type LayerId = "L2" | "L3" | "L4" | "L5" | "L6";

export interface CheckItem {
	id: LayerId;
	label: string;
	status: CheckStatus;
	code: CheckCode;
	detail: string;
}

export interface WritePermissionResult {
	items: CheckItem[];
	canWrite: boolean;
	blockedBy: string[];
}

const LAYER_LABELS: Record<LayerId, string> = {
	L2: "账号状态",
	L3: "邮箱验证",
	L4: "写入权限",
	L5: "注册天数",
	L6: "用户头像",
};

const SKIP_CODES: Record<Exclude<LayerId, "L2">, CheckCode> = {
	L3: "EMAIL_NOT_VERIFIED",
	L4: "CONTENT_ALLOWED",
	L5: "POSTING_RESTRICTIONS_OFF",
	L6: "POSTING_RESTRICTIONS_OFF",
};

function check(id: LayerId, status: CheckStatus, code: CheckCode, detail: string): CheckItem {
	return { id, label: LAYER_LABELS[id], status, code, detail };
}

export function registrationDays(regDate: number, nowSeconds: number): number {
	if (!regDate || regDate <= 0) return 0;
	const delta = nowSeconds - regDate;
	return delta <= 0 ? 0 : Math.floor(delta / 86400);
}

export function userHasAvatar(user: Pick<User, "avatarPath">): boolean {
	return user.avatarPath.length > 0;
}

export function evaluateWritePermission(
	user: User,
	settings: WritePermissionSettings,
	nowSeconds: number,
): WritePermissionResult {
	const l2 = evalStatus(user);
	if (user.status !== 0) {
		const detail =
			user.status === -99 ? "账号已清除，后续检查跳过" : "账号非正常状态，后续检查跳过";
		const skips = (["L3", "L4", "L5", "L6"] as const).map((id) =>
			check(id, "skip", SKIP_CODES[id], detail),
		);
		return finalise([l2, ...skips]);
	}
	const staff = user.role >= 1;
	return finalise([
		l2,
		evalEmail(user),
		evalContentSwitches(settings, staff),
		evalRegistrationDays(user, settings, staff, nowSeconds),
		evalAvatar(user, settings, staff),
	]);
}

function evalStatus(user: User): CheckItem {
	// Prefixed with "账号 " so it doesn't collide with the header <Badge> exact text "正常" in E2E.
	if (user.status === 0) return check("L2", "pass", "STATUS_OK", "账号 正常");
	if (user.status === -1) return check("L2", "fail", "STATUS_BANNED", "账号 已封禁");
	if (user.status === -99) return check("L2", "fail", "STATUS_TOMBSTONE", "账号 已彻底清除");
	return check("L2", "fail", "STATUS_ARCHIVED", `账号 已归档 (status=${user.status})`);
}

function evalEmail(user: User): CheckItem {
	return (user.emailVerifiedAt ?? 0) > 0
		? check("L3", "pass", "EMAIL_VERIFIED", "已验证")
		: check("L3", "fail", "EMAIL_NOT_VERIFIED", "未验证");
}

function evalContentSwitches(settings: WritePermissionSettings, staff: boolean): CheckItem {
	if (staff) return check("L4", "info", "STAFF_BYPASS", "员工用户，绕过站点写开关");
	const { allowNewThread, allowReply } = settings;
	if (allowNewThread && allowReply)
		return check("L4", "pass", "CONTENT_ALLOWED", "发新主题 + 回复 均开启");
	if (!allowNewThread && !allowReply)
		return check("L4", "fail", "CONTENT_DISABLED_BOTH", "发新主题 + 回复 均已关闭");
	if (!allowNewThread) return check("L4", "fail", "CONTENT_DISABLED_THREAD", "发新主题 已关闭");
	return check("L4", "fail", "CONTENT_DISABLED_REPLY", "回复 已关闭");
}

function evalRegistrationDays(
	user: User,
	settings: WritePermissionSettings,
	staff: boolean,
	nowSeconds: number,
): CheckItem {
	if (staff) return check("L5", "info", "STAFF_BYPASS", "员工用户，绕过注册天数门槛");
	if (!settings.postingRestrictionsEnabled)
		return check("L5", "info", "POSTING_RESTRICTIONS_OFF", "发帖门槛未启用");
	const days = registrationDays(user.regDate, nowSeconds);
	return settings.minRegistrationDays <= 0 || days >= settings.minRegistrationDays
		? check("L5", "pass", "REG_DAYS_OK", `${days} 天 ≥ ${settings.minRegistrationDays} 天`)
		: check("L5", "fail", "REG_DAYS_TOO_SHORT", `${days} 天 < ${settings.minRegistrationDays} 天`);
}

function evalAvatar(user: User, settings: WritePermissionSettings, staff: boolean): CheckItem {
	if (staff) return check("L6", "info", "STAFF_BYPASS", "员工用户，绕过头像门槛");
	if (!settings.postingRestrictionsEnabled)
		return check("L6", "info", "POSTING_RESTRICTIONS_OFF", "发帖门槛未启用");
	if (!settings.requireAvatar) return check("L6", "pass", "AVATAR_NOT_REQUIRED", "未强制要求头像");
	return userHasAvatar(user)
		? check("L6", "pass", "AVATAR_PRESENT", "已设置")
		: check("L6", "fail", "AVATAR_MISSING", "未设置");
}

function finalise(items: CheckItem[]): WritePermissionResult {
	const failed = items.filter((it) => it.status === "fail");
	return { items, canWrite: failed.length === 0, blockedBy: failed.map((it) => it.label) };
}
