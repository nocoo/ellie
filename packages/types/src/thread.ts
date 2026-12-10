import type { Thread } from "./types";
import { StickyLevel } from "./types";

export interface ThreadBadge {
	type: string;
	label: string;
	variant: "destructive" | "warning" | "default" | "success" | "secondary";
}

export type ThreadBadgeSource = Pick<
	Thread,
	"typeName" | "sticky" | "digest" | "closed" | "special" | "moderationStatus"
>;

const SPECIAL_BADGES: Record<number, { label: string; variant: ThreadBadge["variant"] }> = {
	1: { label: "投票", variant: "default" },
	2: { label: "交易", variant: "warning" },
	3: { label: "悬赏", variant: "warning" },
	4: { label: "活动", variant: "default" },
	5: { label: "辩论", variant: "default" },
};

export interface GetThreadBadgesOptions {
	includeTypeNameBadge?: boolean;
}

export function getThreadBadges(
	thread: ThreadBadgeSource,
	options: GetThreadBadgesOptions = {},
): ThreadBadge[] {
	const { includeTypeNameBadge = true } = options;
	const badges: ThreadBadge[] = [];

	if (includeTypeNameBadge && thread.typeName) {
		badges.push({
			type: "typeName",
			label: thread.typeName,
			variant: "secondary",
		});
	}

	if (thread.sticky === StickyLevel.Global)
		badges.push({
			type: "sticky",
			label: "全局置顶",
			variant: "destructive",
		});
	if (thread.sticky === StickyLevel.Category)
		badges.push({ type: "sticky", label: "分类置顶", variant: "warning" });
	if (thread.sticky === StickyLevel.Forum)
		badges.push({ type: "sticky", label: "置顶", variant: "default" });

	if (thread.moderationStatus === "pending_review") {
		badges.push({ type: "moderation", label: "审核中", variant: "warning" });
	}

	if (thread.digest > 0) {
		const level = thread.digest > 1 ? ` ${"I".repeat(thread.digest)}` : "";
		badges.push({
			type: "digest",
			label: `精华${level}`,
			variant: "success",
		});
	}

	if (thread.closed === 1) badges.push({ type: "closed", label: "锁定", variant: "secondary" });

	if (thread.special > 0 && SPECIAL_BADGES[thread.special]) {
		const badge = SPECIAL_BADGES[thread.special];
		badges.push({
			type: "special",
			label: badge.label,
			variant: badge.variant,
		});
	}

	return badges;
}

export interface HighlightStyle {
	color: string | null;
	bold: boolean;
	italic: boolean;
	underline: boolean;
}

export function decodeHighlight(highlight: number): HighlightStyle | null {
	if (highlight === 0) return null;

	const colorBits = highlight & 0xffffff;
	const color = colorBits > 0 ? `#${colorBits.toString(16).padStart(6, "0")}` : null;

	const bold = (highlight & (1 << 24)) !== 0;
	const italic = (highlight & (1 << 25)) !== 0;
	const underline = (highlight & (1 << 26)) !== 0;

	return { color, bold, italic, underline };
}
