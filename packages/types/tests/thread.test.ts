import type { Thread } from "@ellie/types";
import { decodeHighlight, getThreadBadges, StickyLevel } from "@ellie/types";
import { describe, expect, it } from "vitest";

const makeThread = (overrides: Partial<Thread> = {}): Thread => ({
	id: 1,
	forumId: 1,
	authorId: 1,
	authorName: "alice",
	authorAvatarPath: "",
	subject: "Test Thread",
	createdAt: 0,
	lastPostAt: 0,
	lastPoster: "",
	lastPosterId: 0,
	lastPosterAvatarPath: "",
	replies: 0,
	views: 0,
	closed: 0,
	sticky: StickyLevel.None,
	digest: 0,
	special: 0,
	highlight: 0,
	recommends: 0,
	typeName: "",
	...overrides,
});

describe("getThreadBadges", () => {
	it("returns empty array and omits moderation/unknown special badges on normal threads", () => {
		expect(getThreadBadges(makeThread())).toEqual([]);
		expect(getThreadBadges(makeThread({ special: 99 })).find((b) => b.type === "special")).toBe(
			undefined,
		);
		expect(getThreadBadges(makeThread()).find((b) => b.type === "moderation")).toBe(undefined);
	});

	it.each<[Partial<Thread>, { type: string; label: string; variant: string }]>([
		[{ typeName: "讨论" }, { type: "typeName", label: "讨论", variant: "secondary" }],
		[{ sticky: StickyLevel.Global }, { type: "sticky", label: "全局置顶", variant: "destructive" }],
		[{ sticky: StickyLevel.Category }, { type: "sticky", label: "分类置顶", variant: "warning" }],
		[{ sticky: StickyLevel.Forum }, { type: "sticky", label: "置顶", variant: "default" }],
		[{ digest: 1 }, { type: "digest", label: "精华", variant: "success" }],
		[{ digest: 2 }, { type: "digest", label: "精华 II", variant: "success" }],
		[{ digest: 3 }, { type: "digest", label: "精华 III", variant: "success" }],
		[{ closed: 1 }, { type: "closed", label: "锁定", variant: "secondary" }],
		[{ special: 1 }, { type: "special", label: "投票", variant: "default" }],
		[{ special: 2 }, { type: "special", label: "交易", variant: "warning" }],
		[{ special: 3 }, { type: "special", label: "悬赏", variant: "warning" }],
		[{ special: 4 }, { type: "special", label: "活动", variant: "default" }],
		[{ special: 5 }, { type: "special", label: "辩论", variant: "default" }],
		[
			{ sticky: StickyLevel.Moderating, moderationStatus: "pending_review" },
			{ type: "moderation", label: "审核中", variant: "warning" },
		],
	])("includes badge for %o", (overrides, badge) => {
		expect(getThreadBadges(makeThread(overrides))).toContainEqual(badge);
	});

	it("orders badges as typeName -> sticky -> digest -> closed -> special", () => {
		const badges = getThreadBadges(
			makeThread({
				typeName: "讨论",
				sticky: StickyLevel.Global,
				digest: 2,
				closed: 1,
				special: 1,
			}),
		);
		expect(badges.map((b) => b.type)).toEqual([
			"typeName",
			"sticky",
			"digest",
			"closed",
			"special",
		]);
	});

	it("respects includeTypeNameBadge option (default, true, false, empty, and tombstone typeName)", () => {
		expect(getThreadBadges(makeThread({ typeName: "讨论" }))[0]).toEqual({
			type: "typeName",
			label: "讨论",
			variant: "secondary",
		});
		expect(
			getThreadBadges(makeThread({ typeName: "讨论" }), { includeTypeNameBadge: true }).find(
				(b) => b.type === "typeName",
			),
		).toBeDefined();

		const suppressed = getThreadBadges(
			makeThread({ typeName: "讨论", sticky: StickyLevel.Forum, digest: 1 }),
			{ includeTypeNameBadge: false },
		).map((b) => b.type);
		expect(suppressed).toEqual(["sticky", "digest"]);

		expect(
			getThreadBadges(makeThread({ typeName: "" }), { includeTypeNameBadge: false }).find(
				(b) => b.type === "typeName",
			),
		).toBeUndefined();

		expect(
			getThreadBadges(makeThread({ typeName: "已停用分类" }), { includeTypeNameBadge: true })[0],
		).toEqual({
			type: "typeName",
			label: "已停用分类",
			variant: "secondary",
		});
	});
});

describe("decodeHighlight", () => {
	it.each([
		[0, null],
		[0xff0000, { color: "#ff0000", bold: false, italic: false, underline: false }],
		[0x0000ff, { color: "#0000ff", bold: false, italic: false, underline: false }],
		[1 << 24, { color: null, bold: true, italic: false, underline: false }],
		[1 << 25, { color: null, bold: false, italic: true, underline: false }],
		[1 << 26, { color: null, bold: false, italic: false, underline: true }],
		[
			0x336699 | (1 << 24) | (1 << 25) | (1 << 26),
			{ color: "#336699", bold: true, italic: true, underline: true },
		],
		[0x000001, { color: "#000001", bold: false, italic: false, underline: false }],
		[(1 << 24) | (1 << 25), { color: null, bold: true, italic: true, underline: false }],
	])("decodes highlight %# -> %o", (value, expected) => {
		expect(decodeHighlight(value)).toEqual(expected);
	});
});
