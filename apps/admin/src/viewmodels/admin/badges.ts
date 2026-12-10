export type AdminBadgeVariant = "info" | "neutral" | "danger" | "success" | "warning";

const USER_STATUS_VARIANTS: Record<number, AdminBadgeVariant> = {
	[-1]: "danger",
	[-2]: "neutral",
	[-99]: "neutral",
};

const USER_ROLE_VARIANTS: Record<number, AdminBadgeVariant> = {
	1: "danger",
	2: "warning",
	3: "info",
};

const REPORT_STATUS_VARIANTS: Record<"pending" | "resolved" | "dismissed", AdminBadgeVariant> = {
	pending: "warning",
	resolved: "success",
	dismissed: "neutral",
};

const REPORT_TYPE_VARIANTS: Record<"thread" | "post" | "user", AdminBadgeVariant> = {
	thread: "info",
	post: "neutral",
	user: "warning",
};

export const userStatusVariant = (status: number): AdminBadgeVariant =>
	USER_STATUS_VARIANTS[status] ?? "success";

export const userRoleVariant = (role: number): AdminBadgeVariant =>
	USER_ROLE_VARIANTS[role] ?? "neutral";

export const threadStickyVariant = (level: number): AdminBadgeVariant =>
	level > 0 ? "warning" : "neutral";

export const threadDigestVariant = (level: number): AdminBadgeVariant =>
	level > 0 ? "success" : "neutral";

export const threadClosedVariant = (closed: number): AdminBadgeVariant =>
	closed > 0 ? "danger" : "neutral";

export const threadHighlightVariant = (highlight: number): AdminBadgeVariant =>
	highlight > 0 ? "info" : "neutral";

export const reportStatusVariant = (
	status: "pending" | "resolved" | "dismissed",
): AdminBadgeVariant => REPORT_STATUS_VARIANTS[status];

export const reportTypeVariant = (type: "thread" | "post" | "user"): AdminBadgeVariant =>
	REPORT_TYPE_VARIANTS[type];

export const forumStatusVariant = (status: number): AdminBadgeVariant =>
	status === 1 ? "success" : "neutral";

export const forumTypeVariant = (type: "group" | "forum" | "sub"): AdminBadgeVariant =>
	type === "group" ? "info" : "neutral";

export const censorActionVariant = (action: "ban" | "replace"): AdminBadgeVariant =>
	action === "ban" ? "danger" : "neutral";

export const ipBanStateVariant = (banned: boolean): AdminBadgeVariant =>
	banned ? "danger" : "success";

export const ipBanExpiryVariant = (hasExpiry: boolean): AdminBadgeVariant =>
	hasExpiry ? "neutral" : "warning";

export const FIRST_POST_VARIANT: AdminBadgeVariant = "info";
