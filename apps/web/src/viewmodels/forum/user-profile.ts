import { formatLocaleDate, formatNumber } from "@ellie/shared";
import {
	type User,
	type UserCheckinSummary,
	type UserPostHistoryItem,
	UserRole,
	UserStatus,
} from "@ellie/types";

export type ProfileTab = "threads" | "posts" | "digest";

export interface ProfileStats {
	threads: number;
	posts: number;
	credits: number;
	coins: number;
}

export const PROFILE_TABS: { key: ProfileTab; label: string }[] = [
	{ key: "threads", label: "主题" },
	{ key: "posts", label: "回复" },
	{ key: "digest", label: "精华" },
];

export function formatUserRole(role: UserRole): string {
	switch (role) {
		case UserRole.Admin:
			return "管理员";
		case UserRole.SuperMod:
			return "超级版主";
		case UserRole.Mod:
			return "版主";
		default:
			return "用户";
	}
}

export function getUserRoleBadgeProps(role: UserRole): {
	tone: "neutral" | "info" | "danger";
	variant?: "outline";
} {
	switch (role) {
		case UserRole.Admin:
			return { tone: "danger" };
		case UserRole.SuperMod:
			return { tone: "info" };
		case UserRole.Mod:
			return { tone: "neutral" };
		default:
			return { tone: "neutral", variant: "outline" };
	}
}

export function formatUserStatus(status: UserStatus): string {
	switch (status) {
		case UserStatus.Active:
			return "正常";
		case UserStatus.Banned:
			return "已封禁";
		case UserStatus.Archived:
			return "已归档";
		default:
			return "未知";
	}
}

export function buildProfileStats(user: User): ProfileStats {
	return {
		threads: user.threads,
		posts: user.posts,
		credits: user.credits,
		coins: user.coins ?? 0,
	};
}

export function resolveTab(raw: string | undefined): ProfileTab {
	if (raw === "posts") return "posts";
	if (raw === "digest") return "digest";
	return "threads";
}

/**
 * Runtime guard for the new `UserPostHistoryItem` shape (`{ post, thread }`).
 *
 * Defends against a partially-deployed environment where the web app already
 * imports the new type but the Worker still returns plain `Post[]` — we must
 * NOT cast such payloads or destructure `item.post`, both would crash at
 * render time.
 *
 * The guard validates EVERY field `UserProfileListRow` actually reads, not
 * just the discriminating pair `{post, thread}`. In particular `replies`,
 * `views`, `lastPostAt`, `closed/sticky/digest/special/highlight` and
 * `typeName` are all required — `formatCompactNumber(thread.replies)` and
 * the badge helpers would otherwise throw on a partial payload that happens
 * to carry `post`/`thread` envelopes but missing inner fields. Lives in this
 * non-server-only module so `UserPostsTab` can reuse the same check.
 */
export function isUserPostHistoryItem(value: unknown): value is UserPostHistoryItem {
	if (!value || typeof value !== "object") return false;
	const v = value as { post?: unknown; thread?: unknown };
	if (!v.post || typeof v.post !== "object") return false;
	if (!v.thread || typeof v.thread !== "object") return false;
	const p = v.post as { id?: unknown; createdAt?: unknown };
	if (typeof p.id !== "number" || typeof p.createdAt !== "number") return false;
	const t = v.thread as {
		id?: unknown;
		forumId?: unknown;
		subject?: unknown;
		replies?: unknown;
		views?: unknown;
		createdAt?: unknown;
		lastPostAt?: unknown;
		closed?: unknown;
		sticky?: unknown;
		digest?: unknown;
		special?: unknown;
		highlight?: unknown;
		typeName?: unknown;
	};
	return (
		typeof t.id === "number" &&
		typeof t.forumId === "number" &&
		typeof t.subject === "string" &&
		typeof t.replies === "number" &&
		typeof t.views === "number" &&
		typeof t.createdAt === "number" &&
		typeof t.lastPostAt === "number" &&
		typeof t.closed === "number" &&
		typeof t.sticky === "number" &&
		typeof t.digest === "number" &&
		typeof t.special === "number" &&
		typeof t.highlight === "number" &&
		typeof t.typeName === "string"
	);
}

export function formatGender(gender: number): string | null {
	switch (gender) {
		case 1:
			return "男";
		case 2:
			return "女";
		default:
			return null;
	}
}

export function formatBirthday(year: number, month: number, day: number): string | null {
	if (year === 0 && month === 0 && day === 0) return null;
	const parts: string[] = [];
	if (year > 0) parts.push(`${year}年`);
	if (month > 0) parts.push(`${month}月`);
	if (day > 0) parts.push(`${day}日`);
	return parts.join("") || null;
}

export function formatLocation(
	province: string | undefined | null,
	city: string | undefined | null,
): string | null {
	const p = (province ?? "").trim();
	const c = (city ?? "").trim();
	if (!p && !c) return null;
	if (p && c) return `${p} ${c}`;
	return p || c;
}

export function formatOlTime(hours: number): string | null {
	if (hours <= 0) return null;
	return `${formatNumber(hours)} 小时`;
}

export function formatLastActivity(timestamp: number): string | null {
	return formatLocaleDate(timestamp);
}

/**
 * Format the check-in level label, e.g. "Lv.5 常住居民I".
 * Returns null when the user has no resolved level (never checked in).
 */
export function formatCheckinLevel(checkin: UserCheckinSummary | null): string | null {
	if (!checkin?.level) return null;
	return `Lv.${checkin.level.level} ${checkin.level.label}`;
}

export function formatCheckinDays(totalDays: number | undefined | null): string | null {
	if (!totalDays || totalDays <= 0) return null;
	return `签到 ${formatNumber(totalDays)} 天`;
}
