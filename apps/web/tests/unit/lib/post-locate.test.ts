import { describe, expect, it } from "vitest";
import {
	buildLocatedThreadUrl,
	resolveHashPostAction,
	resolvePostJumpFallback,
	shouldNavigateToLocatedUrl,
} from "@/lib/post-locate";

describe("buildLocatedThreadUrl", () => {
	it("omits page segment for page 1 and non-positive pages", () => {
		expect(buildLocatedThreadUrl({ threadId: 671274, postId: 8509886, page: 1 })).toBe(
			"/threads/671274#post-8509886",
		);
		expect(buildLocatedThreadUrl({ threadId: 671274, postId: 8509886, page: 0 })).toBe(
			"/threads/671274#post-8509886",
		);
	});

	it("includes path-segment page for page >= 2", () => {
		expect(buildLocatedThreadUrl({ threadId: 671274, postId: 8729611, page: 17 })).toBe(
			"/threads/671274/17#post-8729611",
		);
	});
});

describe("resolvePostJumpFallback", () => {
	it("returns canonical /threads/:tid for a strictly valid tid", () => {
		expect(resolvePostJumpFallback("671274")).toBe("/threads/671274");
	});

	it.each([
		undefined,
		"",
		"0",
		"-5",
		"0123",
		"abc",
		"671274/evil",
		"9999999999999",
		["671274", "1"],
	])("rejects invalid fallback tid %o", (raw) => {
		expect(resolvePostJumpFallback(raw as string | string[] | undefined)).toBeNull();
	});
});

describe("resolveHashPostAction", () => {
	const pagePosts = new Set([8729611, 8729612]);

	it("scrolls directly when #post-NNN is on the current page", () => {
		expect(resolveHashPostAction("#post-8729611", pagePosts)).toEqual({
			type: "scroll",
			postId: 8729611,
			normalizedHash: "#post-8729611",
			needsHashNormalize: false,
		});
	});

	it("scrolls and normalizes hash when legacy #pidNNN is on the current page", () => {
		expect(resolveHashPostAction("#pid8729611", pagePosts)).toEqual({
			type: "scroll",
			postId: 8729611,
			normalizedHash: "#post-8729611",
			needsHashNormalize: true,
		});
	});

	it("requests cross-page locate when #pidNNN or #post-NNN is absent from current page", () => {
		expect(resolveHashPostAction("#pid8509887", pagePosts)).toEqual({
			type: "locate",
			postId: 8509887,
		});
		expect(resolveHashPostAction("#post-8509887", pagePosts)).toEqual({
			type: "locate",
			postId: 8509887,
		});
	});

	it.each(["", "#", "#top", "#pid0", "#pid01", "#pid9999999999999", "#post-abc"])(
		"ignores non-post or invalid hash %s",
		(hash) => {
			expect(resolveHashPostAction(hash, pagePosts)).toEqual({ type: "none" });
		},
	);
});

describe("shouldNavigateToLocatedUrl", () => {
	it("returns true when target pathname differs from current pathname", () => {
		expect(
			shouldNavigateToLocatedUrl("/threads/671274/17", "/threads/671274/16#post-8729611"),
		).toBe(true);
		expect(shouldNavigateToLocatedUrl("/threads/671274", "/threads/671274/17#post-8729611")).toBe(
			true,
		);
	});

	it("returns false when already on the exact target pathname (prevents redirect loop)", () => {
		expect(
			shouldNavigateToLocatedUrl("/threads/671274/17", "/threads/671274/17#post-8729611"),
		).toBe(false);
		expect(shouldNavigateToLocatedUrl("/threads/671274", "/threads/671274#post-8509886")).toBe(
			false,
		);
	});
});
