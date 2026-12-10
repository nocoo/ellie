// Unified visibility filtering constants and helpers
// Centralizes the visibility rules that were scattered across handlers
//
// Visibility rules (from 9 security audits):
// - Threads: sticky >= 0 means visible (negative = hidden/deleted/placeholder)
// - Posts: invisible = 0 means visible (other values = deleted/pending/ignored)
// - Users: status >= 0 means normal (negative = banned/archived/placeholder)
// - Forums: status = 1 means active, plus visibility level check

import type { ForumVisibility, VisibilityContext } from "@ellie/types";
import { UserRole } from "@ellie/types";

export const THREAD_VISIBLE = "sticky >= 0";

// ─── Sticky levels ──────────────────────────────────────────
// Mirror Discuz `displayorder`: 0 normal, 1 forum-pinned, 2 site-wide
// announcement (visible at the top of every forum), 3 category-pinned.
// Centralized so call sites don't sprinkle magic numbers.

export const STICKY_GLOBAL = 2;

export const STICKY_FORUM = 1;

export const STICKY_NONE = 0;

export const STICKY_MODERATED = -2;

export const POST_VISIBLE = "invisible = 0";

export const USER_ACTIVE = "status >= 0";

export const threadVisible = (alias = "t") => `${alias}.sticky >= 0`;

export const postVisible = (alias = "p") => `${alias}.invisible = 0`;

export const forumActive = (alias = "f") => `${alias}.status = 1`;

export function isForumActive<T extends { status: number }>(
	forum: T | null | undefined,
): forum is T {
	return forum != null && forum.status === 1;
}

// Reusable VisibilityContext for the anonymous (logged-out) caller. The
// shape never varies, so we hand out a frozen singleton instead of
// allocating a fresh object on every request — the hottest list endpoints
// (forum.list, thread.list) build one of these per call.
const ANONYMOUS_VIS_CTX: VisibilityContext = Object.freeze({
	isLoggedIn: false,
	role: UserRole.User,
}) as VisibilityContext;

export function buildVisibilityContext(
	user: { userId: number; role: number } | null,
): VisibilityContext {
	if (user === null) return ANONYMOUS_VIS_CTX;
	return {
		isLoggedIn: true,
		role: user.role,
	};
}

export function buildForumVisibilityFilter(visCtx: VisibilityContext, alias = "f"): string {
	const conditions: string[] = [`${alias}.visibility = 'public'`];

	if (visCtx.isLoggedIn) {
		conditions.push(`${alias}.visibility = 'members'`);
	}
	if (
		visCtx.role === UserRole.Mod ||
		visCtx.role === UserRole.SuperMod ||
		visCtx.role === UserRole.Admin
	) {
		conditions.push(`${alias}.visibility = 'staff'`);
	}
	if (visCtx.role === UserRole.Admin) {
		conditions.push(`${alias}.visibility = 'admin'`);
	}

	return `(${conditions.join(" OR ")})`;
}

export function buildForumFilter(visCtx: VisibilityContext, alias = "f"): string {
	const statusFilter = forumActive(alias);
	const visibilityFilter = buildForumVisibilityFilter(visCtx, alias);
	return `${statusFilter} AND ${visibilityFilter}`;
}

export function canViewForumVisibility(
	visibility: ForumVisibility,
	visCtx: VisibilityContext,
): boolean {
	switch (visibility) {
		case "public":
			return true;
		case "members":
			return visCtx.isLoggedIn;
		case "staff":
			return (
				visCtx.role === UserRole.Mod ||
				visCtx.role === UserRole.SuperMod ||
				visCtx.role === UserRole.Admin
			);
		case "admin":
			return visCtx.role === UserRole.Admin;
		default:
			return false;
	}
}

/**
 * Whether a viewer can READ a thread's content (thread row, posts, attachments,
 * post-comments) given the source forum's visibility level and the thread's
 * sticky flag.
 *
 * Rule: site-wide announcements (sticky === STICKY_GLOBAL) are readable from
 * any visibility context. Discuz's "全站公告" / `displayorder=2` is shown at
 * the top of every forum's thread list (see `list()` in `handlers/thread.ts`,
 * SQL `(forum_id = ? OR sticky = STICKY_GLOBAL)`), so the read path has to
 * match — otherwise the title is visible but the detail / posts / comments /
 * attachments all 403 with "Access denied".
 *
 * Non-global threads still gate on source forum visibility.
 *
 * Forum-status (`isForumActive`) and thread-row visibility (`sticky >= 0`)
 * are intentionally NOT folded in here. Callers keep checking those
 * separately so a deleted / paused source forum (status ≠ 1) or a hidden
 * thread (sticky < 0) is still treated as not-found even if it was a
 * global announcement before.
 *
 * Write paths (create post / reply / rate) are NOT covered by this helper —
 * they must keep using `canViewForumVisibility` directly so posting to a
 * non-public source forum still requires the appropriate role.
 */
export function canReadThreadContent(args: {
	sticky: number;
	forumVisibility: ForumVisibility;
	visCtx: VisibilityContext;
}): boolean {
	if (args.sticky === STICKY_GLOBAL) return true;
	return canViewForumVisibility(args.forumVisibility, args.visCtx);
}

/**
 * Whether a viewer can see a moderated thread (sticky === STICKY_MODERATED).
 *
 * Allowed viewers:
 * - The thread's author
 * - A forum moderator (role=Mod AND userId in forum.moderator_ids)
 * - Super moderator (role=SuperMod)
 * - Admin (role=Admin)
 *
 * Everyone else gets 404 (not 403, to avoid leaking existence).
 */
export function canViewModeratedThread(args: {
	authorId: number;
	forumModeratorIds: string;
	user: { userId: number; role: number } | null;
}): boolean {
	if (!args.user) return false;
	if (args.user.userId === args.authorId) return true;
	if (args.user.role === UserRole.Admin || args.user.role === UserRole.SuperMod) return true;
	if (args.user.role === UserRole.Mod) {
		const ids = args.forumModeratorIds
			? args.forumModeratorIds
					.split(",")
					.map((s) => Number.parseInt(s.trim(), 10))
					.filter((n) => !Number.isNaN(n))
			: [];
		return ids.includes(args.user.userId);
	}
	return false;
}
