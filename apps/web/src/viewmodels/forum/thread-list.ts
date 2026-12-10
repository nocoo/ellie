import { getStaticImageUrl } from "@ellie/shared";
import { decodeHighlight, getThreadBadges, StickyLevel, type Thread } from "@ellie/types";

export type ThreadSort = "latest" | "newest" | "hot";

export interface ThreadListFilters {
	forumId?: number;
	sort: ThreadSort;
	digestOnly: boolean;
	typeId?: number | null;
}

export interface ThreadDisplayItem {
	thread: Thread;
	badges: ReturnType<typeof getThreadBadges>;
	highlight: ReturnType<typeof decodeHighlight>;
	iconSrc: string;
	digestSrc: string | null;
	isGlobalAnnouncement: boolean;
}

export interface ThreadListState {
	items: ThreadDisplayItem[];
	loading: boolean;
	error: string | null;
	sort: ThreadSort;
	digestOnly: boolean;
	nextCursor: string | null;
	prevCursor: string | null;
	total: number;
}

/**
 * Lower-bound displayed page count (doc/29): at least the current page,
 * one more while hasNext holds, and never below the cached authoritative
 * total. A real requested page is never clamped down to a stale total, and
 * an empty final page keeps its number so the previous page stays reachable.
 */
export function lowerBoundPages(
	page: number,
	limit: number,
	total: number,
	hasNext: boolean,
): number {
	const safePage = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
	const safeLimit = Number.isFinite(limit) && limit >= 1 ? Math.floor(limit) : 1;
	const safeTotal = Number.isFinite(total) && total >= 0 ? Math.floor(total) : 0;
	const fromTotal = Math.max(1, Math.ceil(safeTotal / safeLimit));
	return Math.max(fromTotal, safePage, hasNext ? safePage + 1 : 1);
}

export function enrichThreads(
	threads: Thread[],
	options: { includeTypeNameBadge?: boolean; postsPerPage?: number } = {},
): ThreadDisplayItem[] {
	const { includeTypeNameBadge = true, postsPerPage = 20 } = options;
	return threads.map((thread) => ({
		thread,
		badges: filterIconRedundantBadges(getThreadBadges(thread, { includeTypeNameBadge })),
		highlight: decodeHighlight(thread.highlight),
		iconSrc: getThreadIconSrc(thread, postsPerPage),
		digestSrc: getDigestIconSrc(thread.digest),
		isGlobalAnnouncement: thread.sticky === StickyLevel.Global,
	}));
}

export function highlightStyle(
	hl: ReturnType<typeof decodeHighlight>,
): Record<string, string> | undefined {
	if (!hl) return undefined;
	const style: Record<string, string> = {};
	if (hl.color) style.color = hl.color;
	if (hl.bold) style.fontWeight = "bold";
	if (hl.italic) style.fontStyle = "italic";
	if (hl.underline) style.textDecoration = "underline";
	return Object.keys(style).length > 0 ? style : undefined;
}

/**
 * Resolve the classic Discuz folder/pin icon for a thread row.
 * Returns a CDN URL for the appropriate GIF icon.
 *
 * Priority matches forumdisplay_list.htm <td class="icn">:
 *   closed → special(1-5) → sticky(1-4) → folder_hot/new/common
 *
 * Note: digest is NOT included here — it appears to the right of the
 * title (see getDigestIconSrc), matching the original Discuz <th> layout.
 */
export function getThreadIconSrc(
	thread: {
		closed: number;
		special: number;
		sticky: StickyLevel;
		digest: number;
		lastPostAt: number;
		createdAt: number;
		replies: number;
	},
	postsPerPage = 20,
): string {
	if (thread.closed === 1) return getStaticImageUrl("folder_lock.gif");
	if (thread.special === 1) return getStaticImageUrl("pollsmall.gif");
	if (thread.special === 2) return getStaticImageUrl("tradesmall.gif");
	if (thread.special === 3) return getStaticImageUrl("rewardsmall.gif");
	if (thread.special === 4) return getStaticImageUrl("activitysmall.gif");
	if (thread.special === 5) return getStaticImageUrl("debatesmall.gif");
	if (thread.sticky >= StickyLevel.Forum)
		return getStaticImageUrl(`pin_${Math.min(thread.sticky, 4)}.gif`);
	if (thread.replies > 3 * postsPerPage) return getStaticImageUrl("folder_hot.gif");
	const oneDayAgo = Math.floor(Date.now() / 1000) - 86400;
	if (Math.max(thread.createdAt, thread.lastPostAt) > oneDayAgo)
		return getStaticImageUrl("folder_new.gif");
	return getStaticImageUrl("folder_common.gif");
}

export function getDigestIconSrc(digest: number): string | null {
	if (digest <= 0) return null;
	return getStaticImageUrl(`digest_${Math.min(digest, 3)}.gif`);
}

/**
 * Badge types that are already conveyed by icons (left column or title area).
 * These are filtered out in the thread list to avoid redundancy.
 */
const ICON_REPRESENTED_BADGE_TYPES = new Set(["sticky", "digest", "closed", "special"]);

export function filterIconRedundantBadges(
	badges: ReturnType<typeof getThreadBadges>,
): ReturnType<typeof getThreadBadges> {
	return badges.filter((b) => !ICON_REPRESENTED_BADGE_TYPES.has(b.type));
}

/** A page item: a page number or an "ellipsis" sentinel. */
export type InlinePageItem = number | "ellipsis";

export function getThreadPageCount(replies: number, postsPerPage: number): number {
	if (postsPerPage <= 0) return 1;
	return Math.ceil((replies + 1) / postsPerPage);
}

export function getInlinePageItems(pageCount: number): InlinePageItem[] {
	if (pageCount <= 1) return [];

	const result: InlinePageItem[] = ["ellipsis"];

	if (pageCount <= 6) {
		for (let i = 2; i <= pageCount; i++) result.push(i);
		return result;
	}

	result.push(2, 3, 4, 5, "ellipsis", pageCount);
	return result;
}

export function pageToPostCursor(page: number, postsPerPage: number): string | null {
	if (page <= 1) return null;
	const position = (page - 1) * postsPerPage;
	return btoa(JSON.stringify({ position }));
}

export function getThreadPageUrl(threadId: number, page: number, returnTo?: string): string {
	const base = `/threads/${threadId}`;
	const path = page > 1 ? `${base}/${page}` : base;
	if (!returnTo) return path;
	const params = new URLSearchParams();
	params.set("returnTo", returnTo);
	return `${path}?${params.toString()}`;
}

/**
 * Validate a returnTo path for thread detail pages.
 *
 * Only allows same-forum paths in path-segment canonical form:
 *   • `/forums/{forumId}`
 *   • `/forums/{forumId}/{page}` where page is a positive integer >= 2
 *
 * Returns the validated path or null if invalid (caller falls back to
 * `/forums/{forumId}`). Trailing slashes / extra query params / page=1 /
 * legacy `?page=N` are all rejected so we never round-trip non-canonical
 * URLs through `returnTo`.
 */
export function validateReturnTo(returnTo: string | undefined, forumId: number): string | null {
	if (!returnTo) return null;
	const prefix = `/forums/${forumId}`;
	if (returnTo === prefix) return returnTo;
	const m = new RegExp(`^/forums/${forumId}/([1-9]\\d*)$`).exec(returnTo);
	if (m) {
		const page = Number.parseInt(m[1], 10);
		if (page >= 2) return returnTo;
	}
	return null;
}

export function resolveThreadPostCursor(
	params: { cursor?: string; page?: string; last?: string },
	postsPerPage: number,
): { cursor: string | undefined; isLastPage: boolean } {
	const isLastPage = params.last === "1";

	if (params.cursor) {
		return { cursor: params.cursor, isLastPage: false };
	}

	if (isLastPage) {
		return { cursor: undefined, isLastPage: true };
	}

	if (params.page) {
		const pageNum = Number.parseInt(params.page, 10);
		if (!Number.isNaN(pageNum) && pageNum > 1) {
			const cursor = pageToPostCursor(pageNum, postsPerPage) ?? undefined;
			return { cursor, isLastPage: false };
		}
	}

	return { cursor: undefined, isLastPage: false };
}

export function cursorToPage(cursor: string, postsPerPage: number): number {
	try {
		const decoded = JSON.parse(atob(cursor));
		const position = Number(decoded?.position);
		if (Number.isNaN(position) || position < 0 || postsPerPage <= 0) return 1;
		return Math.floor(position / postsPerPage) + 1;
	} catch {
		return 1;
	}
}

export function resolveCurrentPage(
	params: { cursor?: string; page?: string; last?: string },
	postsPerPage: number,
	totalPages: number,
): number {
	if (params.cursor) {
		const page = cursorToPage(params.cursor, postsPerPage);
		return Math.max(1, Math.min(page, totalPages));
	}

	if (params.last === "1") {
		return totalPages;
	}

	if (params.page) {
		const pageNum = Number.parseInt(params.page, 10);
		if (!Number.isNaN(pageNum)) {
			return Math.max(1, Math.min(pageNum, totalPages));
		}
	}

	return 1;
}
