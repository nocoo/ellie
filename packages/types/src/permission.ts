import type { Forum, Post, Thread, User } from "./types";
import { UserRole, UserStatus } from "./types";

export type PermissionUser = Pick<User, "id" | "username" | "role" | "status">;

export type PermissionForum = Pick<Forum, "moderators">;

export type PermissionPost = Pick<Post, "id" | "authorId">;

export type PermissionThread = Pick<Thread, "id" | "authorId" | "closed">;

function parseModerators(moderators: string): string[] {
	if (!moderators) return [];
	return moderators
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
}

export function canCreateThread(user: PermissionUser | null, _forum: Forum): boolean {
	if (!user) return false;
	return user.status === UserStatus.Active;
}

export function canReplyToThread(user: PermissionUser | null, thread: PermissionThread): boolean {
	if (!user) return false;
	if (user.status !== UserStatus.Active) return false;
	return thread.closed === 0;
}

export function canModerate(user: PermissionUser | null, forum: PermissionForum): boolean {
	if (!user) return false;
	if (user.role === UserRole.Admin || user.role === UserRole.SuperMod) return true;
	if (user.role === UserRole.Mod) {
		const mods = parseModerators(forum.moderators);
		return mods.includes(user.username);
	}
	return false;
}

export function canAccessAdmin(user: PermissionUser | null): boolean {
	if (!user) return false;
	return user.role === UserRole.Admin || user.role === UserRole.SuperMod;
}

export function canManageUsers(user: PermissionUser | null): boolean {
	if (!user) return false;
	return user.role === UserRole.Admin;
}

export function canEditPost(
	user: PermissionUser | null,
	post: PermissionPost,
	forum: PermissionForum,
): boolean {
	if (!user) return false;
	if (user.id === post.authorId) return true;
	return canModerate(user, forum);
}

/**
 * Can user delete this post?
 * - Author: can delete own posts
 * - Admin/SuperMod: can delete any post
 * - Mod: CANNOT delete posts (per permission matrix)
 */
export function canDeletePost(
	user: PermissionUser | null,
	post: PermissionPost,
	_forum: PermissionForum,
): boolean {
	if (!user) return false;
	if (user.id === post.authorId) return true;
	// Only Admin/SuperMod can delete others' posts — Mod cannot
	return user.role === UserRole.Admin || user.role === UserRole.SuperMod;
}

/**
 * Can user delete this thread?
 * - Author: can delete own threads
 * - Admin/SuperMod: can delete any thread
 * - Mod: CANNOT delete threads (per permission matrix)
 */
export function canDeleteThread(
	user: PermissionUser | null,
	thread: { authorId: number },
	_forum: PermissionForum,
): boolean {
	if (!user) return false;
	if (user.id === thread.authorId) return true;
	// Only Admin/SuperMod can delete others' threads — Mod cannot
	return user.role === UserRole.Admin || user.role === UserRole.SuperMod;
}

export function canManageThread(user: PermissionUser | null, forum: PermissionForum): boolean {
	return canModerate(user, forum);
}

export function canEditThreadSubject(
	user: PermissionUser | null,
	thread: PermissionThread,
	forum: PermissionForum,
): boolean {
	if (!user) return false;
	if (canModerate(user, forum)) return true;
	if (user.status !== UserStatus.Active) return false;
	if (user.id !== thread.authorId) return false;
	return thread.closed === 0;
}

export function canMoveThread(user: PermissionUser | null): boolean {
	if (!user) return false;
	return user.role === UserRole.Admin || user.role === UserRole.SuperMod;
}
