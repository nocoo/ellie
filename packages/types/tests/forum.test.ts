import type { Forum, ForumVisibility } from "@ellie/types";
import {
	buildForumTree,
	canViewForumVisibility,
	type ForumTreeNode,
	filterVisibleForums,
	findForumAncestors,
	UserRole,
	type VisibilityContext,
} from "@ellie/types";
import { describe, expect, it } from "vitest";

const makeForum = (overrides: Partial<Forum> & { id: number; parentId: number }): Forum =>
	({
		name: `Forum ${overrides.id}`,
		description: "",
		icon: "",
		displayOrder: 0,
		threads: 0,
		posts: 0,
		type: "forum" as const,
		status: 1,
		visibility: "public" as ForumVisibility,
		moderators: "",
		moderatorList: [],
		todayThreads: 0,
		lastThreadId: 0,
		lastPostAt: 0,
		lastPoster: "",
		lastPosterId: 0,
		lastPosterAvatarPath: "",
		lastThreadSubject: "",
		...overrides,
	}) as Forum;

const makeNode = (overrides: Partial<ForumTreeNode> & { id: number }): ForumTreeNode => ({
	...makeForum({ parentId: 0, ...overrides }),
	children: [],
	...overrides,
});

const guest: VisibilityContext = { isLoggedIn: false, role: UserRole.User };
const member: VisibilityContext = { isLoggedIn: true, role: UserRole.User };
const staff: VisibilityContext = { isLoggedIn: true, role: UserRole.Mod };
const adminCtx: VisibilityContext = { isLoggedIn: true, role: UserRole.Admin };

describe("buildForumTree", () => {
	it("sorts roots, nests and sorts children, supports 3 levels, skips self-refs, and handles empty", () => {
		const roots = buildForumTree([
			makeForum({ id: 1, parentId: 0, displayOrder: 2 }),
			makeForum({ id: 2, parentId: 0, displayOrder: 1 }),
		]);
		expect(roots.map((f) => f.id)).toEqual([2, 1]);

		const nested = buildForumTree([
			makeForum({ id: 1, parentId: 0 }),
			makeForum({ id: 2, parentId: 1, displayOrder: 3 }),
			makeForum({ id: 3, parentId: 1, displayOrder: 1 }),
			makeForum({ id: 4, parentId: 1, displayOrder: 2 }),
		]);
		expect(nested).toHaveLength(1);
		expect(nested[0].children.map((c) => c.id)).toEqual([3, 4, 2]);

		const deep = buildForumTree([
			makeForum({ id: 1, parentId: 0 }),
			makeForum({ id: 2, parentId: 1 }),
			makeForum({ id: 3, parentId: 2 }),
		]);
		expect(deep[0].children[0].children[0].id).toBe(3);

		const selfRef = buildForumTree([
			makeForum({ id: 1, parentId: 0 }),
			makeForum({ id: 2, parentId: 2 }),
		]);
		expect(selfRef).toHaveLength(1);
		expect(selfRef[0].children).toHaveLength(0);

		expect(buildForumTree([])).toEqual([]);
	});
});

describe("findForumAncestors", () => {
	const forums = [
		makeForum({ id: 1, parentId: 0 }),
		makeForum({ id: 2, parentId: 1 }),
		makeForum({ id: 3, parentId: 2 }),
	];

	it.each<[number, number[]]>([
		[3, [1, 2, 3]],
		[1, [1]],
		[999, []],
	])("returns ancestor path for id=%d -> %o", (targetId, expected) => {
		expect(findForumAncestors(forums, targetId).map((f) => f.id)).toEqual(expected);
	});

	it("handles self-referencing parentId gracefully", () => {
		expect(findForumAncestors([makeForum({ id: 5, parentId: 5 })], 5).map((f) => f.id)).toEqual([
			5,
		]);
	});
});

describe("canViewForumVisibility", () => {
	it.each<[ForumVisibility, VisibilityContext, boolean]>([
		["public", guest, true],
		["public", member, true],
		["members", guest, false],
		["members", member, true],
		["staff", guest, false],
		["staff", member, false],
		["staff", staff, true],
		["staff", adminCtx, true],
		["admin", guest, false],
		["admin", staff, false],
		["admin", adminCtx, true],
		["unknown" as ForumVisibility, guest, true],
	])("visibility=%s with %o -> %s", (visibility, ctx, expected) => {
		expect(canViewForumVisibility(visibility, ctx)).toBe(expected);
	});
});

describe("filterVisibleForums", () => {
	it.each<[number, boolean]>([
		[0, false],
		[-1, false],
		[2, false],
		[3, false],
		[1, true],
	])("status=%d visible -> %s", (status, visible) => {
		const result = filterVisibleForums(makeNode({ id: 1, status }), guest);
		expect(result !== null).toBe(visible);
	});

	it("filters by visibility, defaults to guest, and recursively filters children", () => {
		const membersOnly = makeNode({ id: 1, visibility: "members" });
		expect(filterVisibleForums(membersOnly)).toBeNull();
		expect(filterVisibleForums(membersOnly, guest)).toBeNull();
		expect(filterVisibleForums(membersOnly, member)).not.toBeNull();

		const tree = makeNode({
			id: 1,
			children: [
				makeNode({ id: 2, status: 1 }),
				makeNode({ id: 3, status: 0 }),
				makeNode({ id: 4, visibility: "members" }),
			],
		});
		const result = filterVisibleForums(tree, guest);
		expect(result?.children.map((c) => c.id)).toEqual([2]);
	});
});
