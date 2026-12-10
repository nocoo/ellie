import type { Thread } from "@ellie/types";
import { decodeHighlight, getThreadBadges, StickyLevel } from "@ellie/types";
import { describe, expect, it } from "vitest";
import {
	cursorToPage,
	enrichThreads,
	filterIconRedundantBadges,
	getDigestIconSrc,
	getInlinePageItems,
	getThreadIconSrc,
	getThreadPageCount,
	getThreadPageUrl,
	highlightStyle,
	pageToPostCursor,
	resolveCurrentPage,
	resolveThreadPostCursor,
	validateReturnTo,
} from "@/viewmodels/forum/thread-list";

const CDN_PREFIX = "https://t.no.mt/static/image/common/";

function makeThread(overrides: Partial<Thread> & { id: number }): Thread {
	return {
		forumId: 10,
		authorId: 1,
		authorName: "testuser",
		authorAvatarPath: "",
		subject: "Test thread",
		createdAt: 1711600000,
		lastPostAt: 1711610000,
		lastPoster: "testuser",
		lastPosterId: 1,
		lastPosterAvatarPath: "",
		replies: 0,
		views: 100,
		closed: 0,
		sticky: StickyLevel.None,
		digest: 0,
		special: 0,
		highlight: 0,
		recommends: 0,
		typeName: "",
		isAuthorFirstThread: false,
		isRecommended: false,
		...overrides,
	};
}

function encodePos(position: number): string {
	return btoa(JSON.stringify({ position }));
}

describe("enrichThreads", () => {
	it("handles empty and multiple threads with badges, digestSrc, and highlight", () => {
		expect(enrichThreads([])).toEqual([]);

		const single = enrichThreads([makeThread({ id: 1 })]);
		expect(single).toHaveLength(1);
		expect(single[0]?.thread.id).toBe(1);
		expect(Array.isArray(single[0]?.badges)).toBe(true);
		expect(single[0]?.digestSrc).toBeNull();
		expect(single[0]?.highlight).toBeNull();

		const multi = enrichThreads([
			makeThread({ id: 1, highlight: 0x0000ff }),
			makeThread({ id: 2, digest: 2 }),
		]);
		expect(multi).toHaveLength(2);
		expect(multi[0]?.highlight?.color).toBe("#0000ff");
		expect(multi[1]?.thread.id).toBe(2);
		expect(multi[1]?.digestSrc).toContain("digest_2.gif");
	});

	it.each<[Partial<Thread>, string]>([
		[{ sticky: StickyLevel.Global }, "sticky"],
		[{ digest: 2 }, "digest"],
		[{ closed: 1 }, "closed"],
	])("filters icon-redundant %s badge", (overrides, badgeType) => {
		const [item] = enrichThreads([makeThread({ id: 1, ...overrides })]);
		expect(item?.badges.some((b) => b.type === badgeType)).toBe(false);
	});

	it.each<[StickyLevel, boolean]>([
		[StickyLevel.Global, true],
		[StickyLevel.None, false],
		[StickyLevel.Forum, false],
		[StickyLevel.Category, false],
	])("marks isGlobalAnnouncement=%s only for sticky=%s", (sticky, expected) => {
		const [item] = enrichThreads([makeThread({ id: 1, sticky })]);
		expect(item?.isGlobalAnnouncement).toBe(expected);
	});

	describe("includeTypeNameBadge option", () => {
		it.each<[string, { includeTypeNameBadge?: boolean } | undefined, boolean]>([
			["求购", undefined, true],
			["求购", { includeTypeNameBadge: true }, true],
			["求购", { includeTypeNameBadge: false }, false],
			["", { includeTypeNameBadge: true }, false],
			["", { includeTypeNameBadge: false }, false],
		])("typeName=%j with options=%j -> hasBadge=%s", (typeName, options, expected) => {
			const [item] = enrichThreads([makeThread({ id: 1, typeName })], options);
			expect(item?.badges.some((b) => b.type === "typeName")).toBe(expected);
		});

		it("preserves historical disabled typeName label and unrelated enrichment", () => {
			const [kept] = enrichThreads([makeThread({ id: 1, typeName: "已停用分类" })], {
				includeTypeNameBadge: true,
			});
			expect(kept?.badges.find((b) => b.type === "typeName")?.label).toBe("已停用分类");

			const [suppressed] = enrichThreads(
				[makeThread({ id: 1, typeName: "求购", digest: 2, highlight: 0xff0000 })],
				{ includeTypeNameBadge: false },
			);
			expect(suppressed?.digestSrc).toContain("digest_2.gif");
			expect(suppressed?.highlight?.color).toBe("#ff0000");
		});
	});
});

describe("highlightStyle", () => {
	it("returns undefined for null or empty highlight", () => {
		expect(highlightStyle(null)).toBeUndefined();
		const empty = { color: null, bold: false, italic: false, underline: false };
		expect(highlightStyle(empty as ReturnType<typeof decodeHighlight>)).toBeUndefined();
	});

	it.each<[number, Record<string, string>]>([
		[0xff0000, { color: "#ff0000" }],
		[0x1000000, { fontWeight: "bold" }],
		[0x2000000, { fontStyle: "italic" }],
		[0x4000000, { textDecoration: "underline" }],
		[
			0x1000000 | 0x2000000 | 0xff0000,
			{ color: "#ff0000", fontWeight: "bold", fontStyle: "italic" },
		],
	])("decodes highlight bits %# into CSS style", (bits, expected) => {
		expect(highlightStyle(decodeHighlight(bits))).toEqual(expected);
	});
});

describe("getThreadIconSrc", () => {
	const now = Math.floor(Date.now() / 1000);
	const base = {
		createdAt: 0,
		replies: 0,
		closed: 0,
		special: 0,
		sticky: StickyLevel.None,
		digest: 0,
		lastPostAt: now,
	};

	it.each<[string, Partial<typeof base>, string]>([
		["closed", { closed: 1 }, "folder_lock.gif"],
		["special=1 (poll)", { special: 1 }, "pollsmall.gif"],
		["special=2 (trade)", { special: 2 }, "tradesmall.gif"],
		["special=3 (reward)", { special: 3 }, "rewardsmall.gif"],
		["special=4 (activity)", { special: 4 }, "activitysmall.gif"],
		["special=5 (debate)", { special: 5 }, "debatesmall.gif"],
		["sticky=Forum", { sticky: StickyLevel.Forum }, "pin_1.gif"],
		["sticky=Global", { sticky: StickyLevel.Global }, "pin_2.gif"],
		["sticky=Category", { sticky: StickyLevel.Category }, "pin_3.gif"],
		["sticky capped at 4", { sticky: 5 as StickyLevel }, "pin_4.gif"],
		["digest + recent reply", { digest: 3, lastPostAt: now - 100 }, "folder_new.gif"],
		["digest + old reply", { digest: 2, lastPostAt: now - 100000 }, "folder_common.gif"],
		["recent reply", { lastPostAt: now - 100 }, "folder_new.gif"],
		["old reply", { lastPostAt: now - 100000 }, "folder_common.gif"],
		[
			"closed overrides special/sticky/digest",
			{ closed: 1, special: 1, sticky: StickyLevel.Global, digest: 3 },
			"folder_lock.gif",
		],
		[
			"special overrides sticky/digest",
			{ special: 1, sticky: StickyLevel.Global, digest: 3 },
			"pollsmall.gif",
		],
		["sticky overrides digest/recent", { sticky: StickyLevel.Forum, digest: 2 }, "pin_1.gif"],
	])("%s -> %s", (_label, overrides, expectedFile) => {
		const url = getThreadIconSrc({ ...base, ...overrides });
		expect(url).toContain(CDN_PREFIX);
		expect(url).toContain(expectedFile);
	});

	it("handles newly published threads and hot reply threshold priority", () => {
		expect(
			getThreadIconSrc(makeThread({ id: 1, createdAt: Date.now() / 1000, lastPostAt: 0 })),
		).toContain("folder_new.gif");

		const thread = makeThread({ id: 1, createdAt: Date.now() / 1000, replies: 30 });
		expect(getThreadIconSrc(thread, 10)).toContain("folder_new.gif");
		expect(getThreadIconSrc({ ...thread, replies: 31 }, 10)).toContain("folder_hot.gif");
		expect(getThreadIconSrc({ ...thread, replies: 31, closed: 1 }, 10)).toContain(
			"folder_lock.gif",
		);
	});
});

describe("getDigestIconSrc", () => {
	it.each<[number, string | null]>([
		[0, null],
		[-1, null],
		[1, "digest_1.gif"],
		[2, "digest_2.gif"],
		[3, "digest_3.gif"],
		[5, "digest_3.gif"],
	])("digest=%d -> %s", (level, expected) => {
		const res = getDigestIconSrc(level);
		if (expected === null) {
			expect(res).toBeNull();
		} else {
			expect(res).toContain(CDN_PREFIX);
			expect(res).toContain(expected);
		}
	});
});

describe("filterIconRedundantBadges", () => {
	it.each<[Partial<Thread>, string]>([
		[{ sticky: StickyLevel.Global }, "sticky"],
		[{ digest: 2 }, "digest"],
		[{ closed: 1 }, "closed"],
		[{ special: 1 }, "special"],
	])("removes %s badge already shown by icon", (overrides, badgeType) => {
		const badges = getThreadBadges(makeThread({ id: 1, ...overrides }));
		expect(badges.some((b) => b.type === badgeType)).toBe(true);
		expect(filterIconRedundantBadges(badges).some((b) => b.type === badgeType)).toBe(false);
	});

	it("keeps typeName badge and drops all icon-represented badges", () => {
		const kept = filterIconRedundantBadges(
			getThreadBadges(makeThread({ id: 1, typeName: "讨论", sticky: StickyLevel.Forum })),
		);
		expect(kept.some((b) => b.type === "typeName")).toBe(true);
		expect(kept.some((b) => b.type === "sticky")).toBe(false);

		const empty = filterIconRedundantBadges(
			getThreadBadges(makeThread({ id: 1, sticky: StickyLevel.Forum, digest: 1 })),
		);
		expect(empty).toHaveLength(0);
	});
});

describe("getThreadPageCount & getInlinePageItems", () => {
	it.each<[number, number, number]>([
		[0, 20, 1],
		[19, 20, 1],
		[20, 20, 2],
		[199, 20, 10],
		[50, 10, 6],
		[100, 0, 1],
		[100, -5, 1],
	])("getThreadPageCount(%d, %d) === %d", (replies, ppp, expected) => {
		expect(getThreadPageCount(replies, ppp)).toBe(expected);
	});

	it.each<[number, Array<number | "ellipsis">]>([
		[1, []],
		[2, ["ellipsis", 2]],
		[4, ["ellipsis", 2, 3, 4]],
		[6, ["ellipsis", 2, 3, 4, 5, 6]],
		[7, ["ellipsis", 2, 3, 4, 5, "ellipsis", 7]],
		[100, ["ellipsis", 2, 3, 4, 5, "ellipsis", 100]],
	])("getInlinePageItems(%d) === %j", (pages, expected) => {
		expect(getInlinePageItems(pages)).toEqual(expected);
	});
});

describe("pageToPostCursor & getThreadPageUrl", () => {
	it("returns null for page <= 1 and base64 position for page >= 2", () => {
		expect(pageToPostCursor(1, 20)).toBeNull();
		expect(pageToPostCursor(0, 20)).toBeNull();

		for (const [page, ppp, position] of [
			[2, 20, 20],
			[3, 20, 40],
			[2, 50, 50],
		]) {
			const cursor = pageToPostCursor(page, ppp);
			expect(cursor).not.toBeNull();
			expect(JSON.parse(atob(cursor as string)).position).toBe(position);
		}
	});

	it.each<[number, number, string | undefined, string]>([
		[123, 1, undefined, "/threads/123"],
		[123, 2, undefined, "/threads/123/2"],
		[456, 5, undefined, "/threads/456/5"],
		[123, 1, "/forums/5/4", "/threads/123?returnTo=%2Fforums%2F5%2F4"],
		[123, 3, "/forums/5", "/threads/123/3?returnTo=%2Fforums%2F5"],
	])("getThreadPageUrl(%d, %d, %s) === %s", (tid, page, returnTo, expected) => {
		expect(getThreadPageUrl(tid, page, returnTo)).toBe(expected);
	});
});

describe("resolveThreadPostCursor, cursorToPage & resolveCurrentPage", () => {
	const ppp = 20;
	const totalPages = 10;

	it.each<[Record<string, string>, { cursor?: string; isLastPage: boolean }]>([
		[{}, { cursor: undefined, isLastPage: false }],
		[{ page: "1" }, { cursor: undefined, isLastPage: false }],
		[{ page: "abc" }, { cursor: undefined, isLastPage: false }],
		[
			{ cursor: "abc123", page: "5" },
			{ cursor: "abc123", isLastPage: false },
		],
		[
			{ last: "1", page: "3" },
			{ cursor: undefined, isLastPage: true },
		],
		[
			{ cursor: "abc", last: "1" },
			{ cursor: "abc", isLastPage: false },
		],
	])("resolveThreadPostCursor(%j) -> %j", (params, expected) => {
		expect(resolveThreadPostCursor(params, ppp)).toEqual(expected);
	});

	it.each<[Record<string, string>, number]>([
		[{ page: "2" }, 20],
		[{ page: "3" }, 40],
		[{ last: "0", page: "2" }, 20],
	])("resolveThreadPostCursor(%j) encodes position %d", (params, expectedPos) => {
		const res = resolveThreadPostCursor(params, ppp);
		expect(res.isLastPage).toBe(false);
		expect(JSON.parse(atob(res.cursor as string)).position).toBe(expectedPos);
	});

	it.each<[string, number, number]>([
		[encodePos(0), ppp, 1],
		[encodePos(20), ppp, 2],
		[encodePos(40), ppp, 3],
		[encodePos(25), ppp, 2],
		[encodePos(-20), ppp, 1],
		[btoa(JSON.stringify({ offset: 40 })), ppp, 1],
		[encodePos(20), 0, 1],
		["not-base64!!!", ppp, 1],
	])("cursorToPage(%s, %d) === %d", (cursor, perPage, expected) => {
		expect(cursorToPage(cursor, perPage)).toBe(expected);
	});

	it("round-trips pageToPostCursor and cursorToPage", () => {
		for (const page of [2, 3, 5, 10]) {
			const cursor = pageToPostCursor(page, ppp);
			expect(cursor).not.toBeNull();
			expect(cursorToPage(cursor as string, ppp)).toBe(page);
		}
	});

	it.each<[Record<string, string>, number]>([
		[{}, 1],
		[{ page: "1" }, 1],
		[{ page: "3" }, 3],
		[{ page: "5" }, 5],
		[{ page: "10" }, 10],
		[{ page: "99" }, totalPages],
		[{ page: "0" }, 1],
		[{ page: "-1" }, 1],
		[{ page: "abc" }, 1],
		[{ last: "1" }, totalPages],
		[{ last: "1", page: "3" }, totalPages],
		[{ cursor: encodePos(40), last: "1", page: "5" }, 3],
		[{ cursor: encodePos(999) }, totalPages],
	])("resolveCurrentPage(%j) === %d", (params, expected) => {
		const page = resolveCurrentPage(params, ppp, totalPages);
		expect(page).toBe(expected);
		expect(page > 1).toBe(expected > 1);
		expect(page < totalPages).toBe(expected < totalPages);
	});
});

describe("validateReturnTo", () => {
	const forumId = 5;

	it.each(["/forums/5", "/forums/5/2", "/forums/5/4"])("accepts canonical %s", (path) => {
		expect(validateReturnTo(path, forumId)).toBe(path);
	});

	it.each([
		undefined,
		"",
		"/forums/5/1",
		"/forums/5?page=4",
		"/forums/5?page=1",
		"/forums/99",
		"/forums/99/2",
		"https://evil.com",
		"/users/1",
		"/",
		"/forums/5?evil=1",
		"/forums/5/2?evil=1",
		"/forums/5/abc",
		"/forums/5/0",
		"/forums/5/-1",
		"/forums/5/02",
	])("rejects invalid returnTo %j", (input) => {
		expect(validateReturnTo(input, forumId)).toBeNull();
	});
});
