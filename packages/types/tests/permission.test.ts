import type {
	Forum,
	PermissionForum,
	PermissionPost,
	PermissionThread,
	PermissionUser,
} from "@ellie/types";
import {
	canAccessAdmin,
	canCreateThread,
	canDeletePost,
	canDeleteThread,
	canEditPost,
	canEditThreadSubject,
	canManageThread,
	canManageUsers,
	canModerate,
	canMoveThread,
	canReplyToThread,
	UserRole,
	UserStatus,
} from "@ellie/types";
import { describe, expect, it } from "vitest";

const activeUser: PermissionUser = {
	id: 1,
	username: "alice",
	role: UserRole.User,
	status: UserStatus.Active,
};
const bannedUser: PermissionUser = {
	id: 2,
	username: "banned",
	role: UserRole.User,
	status: UserStatus.Banned,
};
const admin: PermissionUser = {
	id: 10,
	username: "admin",
	role: UserRole.Admin,
	status: UserStatus.Active,
};
const superMod: PermissionUser = {
	id: 11,
	username: "supermod",
	role: UserRole.SuperMod,
	status: UserStatus.Active,
};
const mod: PermissionUser = {
	id: 12,
	username: "mod1",
	role: UserRole.Mod,
	status: UserStatus.Active,
};
const modNotInForum: PermissionUser = {
	id: 13,
	username: "mod2",
	role: UserRole.Mod,
	status: UserStatus.Active,
};

const forumWithMod: PermissionForum = { moderators: "mod1, mod3" };
const forumNoMods: PermissionForum = { moderators: "" };
const ownPost: PermissionPost = { id: 100, authorId: 1 };
const otherPost: PermissionPost = { id: 101, authorId: 99 };
const openThread: PermissionThread = { id: 200, authorId: 1, closed: 0 };
const closedThread: PermissionThread = { id: 201, authorId: 1, closed: 1 };
const bannedAuthorThread: PermissionThread = { id: 200, authorId: bannedUser.id, closed: 0 };
const foreignOpenThread: PermissionThread = { id: 200, authorId: 999, closed: 0 };
const otherThread = { authorId: 99 };
const activeForum = { status: 1 } as Forum;

describe("role and forum permission matrix", () => {
	it.each<[string, PermissionUser | null, boolean]>([
		["anonymous", null, false],
		["active user", activeUser, true],
		["banned user", bannedUser, false],
	])("canCreateThread(%s) -> %s", (_label, user, expected) => {
		expect(canCreateThread(user, activeForum)).toBe(expected);
	});

	it.each<[string, PermissionUser | null, PermissionThread, boolean]>([
		["anonymous", null, openThread, false],
		["active user on open", activeUser, openThread, true],
		["active user on closed", activeUser, closedThread, false],
		["banned user", bannedUser, openThread, false],
	])("canReplyToThread(%s) -> %s", (_label, user, thread, expected) => {
		expect(canReplyToThread(user, thread)).toBe(expected);
	});

	it.each<[string, PermissionUser | null, PermissionForum, boolean]>([
		["anonymous", null, forumWithMod, false],
		["regular user", activeUser, forumWithMod, false],
		["admin in any forum", admin, forumNoMods, true],
		["supermod in any forum", superMod, forumNoMods, true],
		["mod in forum", mod, forumWithMod, true],
		["mod not in forum", modNotInForum, forumWithMod, false],
		["mod in unmoderated forum", mod, forumNoMods, false],
	])("canModerate(%s) -> %s", (_label, user, forum, expected) => {
		expect(canModerate(user, forum)).toBe(expected);
	});

	it.each<[string, PermissionUser | null, boolean]>([
		["anonymous", null, false],
		["regular user", activeUser, false],
		["mod", mod, false],
		["admin", admin, true],
		["supermod", superMod, true],
	])("canAccessAdmin(%s) -> %s", (_label, user, expected) => {
		expect(canAccessAdmin(user)).toBe(expected);
	});

	it.each<[string, PermissionUser | null, boolean]>([
		["anonymous", null, false],
		["regular user", activeUser, false],
		["supermod", superMod, false],
		["admin", admin, true],
	])("canManageUsers(%s) -> %s", (_label, user, expected) => {
		expect(canManageUsers(user)).toBe(expected);
	});

	it.each<[string, PermissionUser | null, PermissionForum, boolean]>([
		["regular user", activeUser, forumWithMod, false],
		["admin", admin, forumNoMods, true],
		["mod in forum", mod, forumWithMod, true],
		["mod not in forum", modNotInForum, forumWithMod, false],
	])("canManageThread(%s) -> %s", (_label, user, forum, expected) => {
		expect(canManageThread(user, forum)).toBe(expected);
	});

	it.each<[string, PermissionUser | null, boolean]>([
		["anonymous", null, false],
		["regular user", activeUser, false],
		["mod", mod, false],
		["admin", admin, true],
		["supermod", superMod, true],
	])("canMoveThread(%s) -> %s", (_label, user, expected) => {
		expect(canMoveThread(user)).toBe(expected);
	});
});

describe("post and thread author/moderator permissions", () => {
	it.each<[string, PermissionUser | null, PermissionPost, PermissionForum, boolean]>([
		["anonymous", null, otherPost, forumWithMod, false],
		["author own post", activeUser, ownPost, forumNoMods, true],
		["user others' post", activeUser, otherPost, forumNoMods, false],
		["admin", admin, otherPost, forumNoMods, true],
		["supermod", superMod, otherPost, forumNoMods, true],
		["mod in forum", mod, otherPost, forumWithMod, true],
		["mod out of forum", modNotInForum, otherPost, forumWithMod, false],
	])("canEditPost(%s) -> %s", (_label, user, post, forum, expected) => {
		expect(canEditPost(user, post, forum)).toBe(expected);
	});

	it.each<[string, PermissionUser | null, PermissionPost, PermissionForum, boolean]>([
		["anonymous", null, otherPost, forumWithMod, false],
		["author own post", activeUser, ownPost, forumNoMods, true],
		["user others' post", activeUser, otherPost, forumNoMods, false],
		["admin", admin, otherPost, forumNoMods, true],
		["supermod", superMod, otherPost, forumNoMods, true],
		["mod others' post", mod, otherPost, forumWithMod, false],
	])("canDeletePost(%s) -> %s", (_label, user, post, forum, expected) => {
		expect(canDeletePost(user, post, forum)).toBe(expected);
	});

	it.each<[string, PermissionUser | null, { authorId: number }, PermissionForum, boolean]>([
		["anonymous", null, otherThread, forumWithMod, false],
		["author own thread", activeUser, { authorId: 1 }, forumNoMods, true],
		["user others' thread", activeUser, otherThread, forumNoMods, false],
		["admin", admin, otherThread, forumNoMods, true],
		["supermod", superMod, otherThread, forumNoMods, true],
		["mod others' thread", mod, otherThread, forumWithMod, false],
	])("canDeleteThread(%s) -> %s", (_label, user, thread, forum, expected) => {
		expect(canDeleteThread(user, thread, forum)).toBe(expected);
	});

	it.each<[string, PermissionUser | null, PermissionThread, PermissionForum, boolean]>([
		["anonymous", null, openThread, forumWithMod, false],
		["active author on open", activeUser, openThread, forumNoMods, true],
		["active author on closed", activeUser, closedThread, forumNoMods, false],
		["banned author on open", bannedUser, bannedAuthorThread, forumNoMods, false],
		["unrelated user", activeUser, foreignOpenThread, forumNoMods, false],
		["mod in forum on closed", mod, closedThread, forumWithMod, true],
		["mod out of forum on others'", modNotInForum, foreignOpenThread, forumWithMod, false],
		["admin on closed", admin, closedThread, forumNoMods, true],
		["supermod on closed", superMod, closedThread, forumNoMods, true],
	])("canEditThreadSubject(%s) -> %s", (_label, user, thread, forum, expected) => {
		expect(canEditThreadSubject(user, thread, forum)).toBe(expected);
	});
});
