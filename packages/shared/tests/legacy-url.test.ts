import { describe, expect, it } from "vitest";
import {
	MAX_LEGACY_URL_LENGTH,
	parseLegacyPidHash,
	parseStrictPositiveId,
	resolveLegacyDiscuzPath,
	rewriteLegacyInternalHref,
} from "../src/legacy-url";

const u = (path: string) => new URL(path, "https://bbs.tongji.net");

describe("parseStrictPositiveId", () => {
	it("accepts positive integers up to 12 digits", () => {
		expect(parseStrictPositiveId("1")).toBe(1);
		expect(parseStrictPositiveId("8729611")).toBe(8729611);
		expect(parseStrictPositiveId("999999999999")).toBe(999999999999);
	});

	it.each([
		null,
		undefined,
		"",
		"0",
		"-1",
		"01",
		"00123",
		"123abc",
		" 123",
		"123 ",
		"1.5",
		"1e5",
		"1000000000000", // 13 digits > cap
		"99999999999999999999",
	])("rejects invalid id %o", (raw) => {
		expect(parseStrictPositiveId(raw)).toBeNull();
	});
});

describe("parseLegacyPidHash", () => {
	it("extracts pid from #pidNNN and #post-NNN", () => {
		expect(parseLegacyPidHash("#pid8729611")).toBe(8729611);
		expect(parseLegacyPidHash("#PID42")).toBe(42);
		expect(parseLegacyPidHash("#post-8729611")).toBe(8729611);
	});

	it.each(["", "#", "#pid0", "#pid01", "#pid-5", "#pidabc", "#pid9999999999999", "#lastpost"])(
		"rejects invalid hash %s",
		(h) => {
			expect(parseLegacyPidHash(h)).toBeNull();
		},
	);
});

describe("resolveLegacyDiscuzPath — Discuz 6/7/X shapes", () => {
	it("resolves /viewthread.php without pid to canonical /threads/:tid[/:page]", () => {
		expect(resolveLegacyDiscuzPath(u("/viewthread.php?tid=671274&page=17&fromuid=75110"))).toEqual({
			destination: "/threads/671274/17",
		});
		expect(resolveLegacyDiscuzPath(u("/viewthread.php?tid=671274&page=1"))).toEqual({
			destination: "/threads/671274",
		});
		expect(resolveLegacyDiscuzPath(u("/viewthread.php?tid=671274&highlight=%2B%B5%AD"))).toEqual({
			destination: "/threads/671274",
		});
		expect(resolveLegacyDiscuzPath(u("/viewthread.php?tid=671274&fid=150&page=2"))).toEqual({
			destination: "/threads/671274/2?returnTo=%2Fforums%2F150",
		});
	});

	it("resolves /viewthread.php with pid query or hash (when allowFragmentPid)", () => {
		expect(
			resolveLegacyDiscuzPath(u("/viewthread.php?tid=671274&page=17&fromuid=75110#pid8729611"), {
				allowFragmentPid: true,
			}),
		).toEqual({ destination: "/posts/8729611?tid=671274", status: 302 });
		expect(resolveLegacyDiscuzPath(u("/viewthread.php?tid=671274&pid=8729611"))).toEqual({
			destination: "/posts/8729611?tid=671274",
			status: 302,
		});
	});

	it("resolves /forumdisplay.php to /forums/:fid[/:page]", () => {
		expect(resolveLegacyDiscuzPath(u("/forumdisplay.php?fid=228"))).toEqual({
			destination: "/forums/228",
		});
		expect(resolveLegacyDiscuzPath(u("/forumdisplay.php?fid=228&page=3&filter=digest"))).toEqual({
			destination: "/forums/228/3",
		});
		expect(resolveLegacyDiscuzPath(u("/forumdisplay.php?fid=0"))).toBeNull();
	});

	it("resolves /redirect.php and /forum.php?mod=redirect for findpost/lastpost/newpost", () => {
		expect(
			resolveLegacyDiscuzPath(u("/redirect.php?goto=findpost&pid=7095419&ptid=482718")),
		).toEqual({ destination: "/posts/7095419?tid=482718", status: 302 });
		expect(resolveLegacyDiscuzPath(u("/redirect.php?goto=findpost&pid=7095419"))).toEqual({
			destination: "/posts/7095419",
			status: 302,
		});
		expect(
			resolveLegacyDiscuzPath(u("/forum.php?mod=redirect&goto=findpost&pid=9121951&ptid=809947")),
		).toEqual({ destination: "/posts/9121951?tid=809947", status: 302 });
		expect(resolveLegacyDiscuzPath(u("/redirect.php?tid=671274&goto=lastpost"))).toEqual({
			destination: "/threads/671274?last=1",
			status: 302,
		});
		expect(resolveLegacyDiscuzPath(u("/forum.php?mod=redirect&goto=newpost&tid=671274"))).toEqual({
			destination: "/threads/671274?last=1",
			status: 302,
		});
	});

	it("resolves static user profile URLs space-uid / profile-uid / space.php / home.php", () => {
		expect(resolveLegacyDiscuzPath(u("/space-uid-157812.html"))).toEqual({
			destination: "/users/157812",
		});
		expect(resolveLegacyDiscuzPath(u("/profile-uid-40233.html"))).toEqual({
			destination: "/users/40233",
		});
		expect(resolveLegacyDiscuzPath(u("/space.php?uid=157812"))).toEqual({
			destination: "/users/157812",
		});
		expect(resolveLegacyDiscuzPath(u("/home.php?mod=space&uid=157812&do=profile"))).toEqual({
			destination: "/users/157812",
		});
		expect(resolveLegacyDiscuzPath(u("/space-uid-0.html"))).toBeNull();
	});

	it("unwraps /frame.php?referer=... strictly for same-host legacy Discuz URLs (single hop)", () => {
		expect(
			resolveLegacyDiscuzPath(
				u("/frame.php?frameon=yes&referer=http%3A//bbs.tongji.net/thread-481468-1-1.html"),
			),
		).toEqual({ destination: "/threads/481468" });
		expect(
			resolveLegacyDiscuzPath(
				u(
					"/frame.php?frameon=yes&referer=http%3A//bbs.tongji.net/viewthread.php%3Ftid%3D671274%26page%3D2",
				),
			),
		).toEqual({ destination: "/threads/671274/2" });
	});

	it("blocks open-redirect, recursion, and unknown paths in /frame.php", () => {
		expect(
			resolveLegacyDiscuzPath(u("/frame.php?referer=https%3A//evil.com/thread-1-1-1.html")),
		).toBeNull();
		expect(
			resolveLegacyDiscuzPath(
				u("/frame.php?referer=https%3A//bbs.tongji.net%40evil.com/thread-1-1-1.html"),
			),
		).toBeNull();
		expect(
			resolveLegacyDiscuzPath(u("/frame.php?referer=http%3A//bbs.tongji.net/arbitrary-path")),
		).toBeNull();
		expect(
			resolveLegacyDiscuzPath(
				u(
					"/frame.php?referer=http%3A//bbs.tongji.net/frame.php%3Freferer%3Dhttp%253A//bbs.tongji.net/thread-1-1-1.html",
				),
			),
		).toBeNull();
		expect(resolveLegacyDiscuzPath(u("/frame.php?referer=javascript%3Aalert(1)"))).toBeNull();
	});

	it("does not rewrite non-continuous pre-Discuz prog=topic::flat URLs", () => {
		expect(resolveLegacyDiscuzPath(u("/index.php?prog=topic::flat&tid=38894"))).toBeNull();
	});
});

describe("rewriteLegacyInternalHref — render-time safety & host isolation", () => {
	it("rewrites exact real-world Tongji BBS links (including relative forum.php)", () => {
		expect(
			rewriteLegacyInternalHref(
				"http://bbs.tongji.net/viewthread.php?tid=671274&page=17&fromuid=75110#pid8729611",
			),
		).toBe("/posts/8729611?tid=671274");
		expect(
			rewriteLegacyInternalHref(
				"http://bbs.tongji.net/redirect.php?goto=findpost&pid=7095419&ptid=482718",
			),
		).toBe("/posts/7095419?tid=482718");
		expect(
			rewriteLegacyInternalHref("forum.php?mod=redirect&goto=findpost&pid=9121951&ptid=809947"),
		).toBe("/posts/9121951?tid=809947");
		expect(rewriteLegacyInternalHref("http://bbs.tongji.net/thread-63879-1-1.html")).toBe(
			"/threads/63879",
		);
		expect(rewriteLegacyInternalHref("http://bbs.tongji.net/thread-63879-3-1.html#pid12345")).toBe(
			"/posts/12345?tid=63879",
		);
		expect(rewriteLegacyInternalHref("http://bbs.tongji.net/forum-140-2.html")).toBe(
			"/forums/140/2",
		);
		expect(rewriteLegacyInternalHref("http://bbs.tongji.net/space-uid-157812.html")).toBe(
			"/users/157812",
		);
	});

	it("NEVER rewrites external Discuz sites or subdomain lookalikes", () => {
		expect(
			rewriteLegacyInternalHref("http://bbs.db.kingsoft.com/viewthread.php?tid=557197"),
		).toBeNull();
		expect(rewriteLegacyInternalHref("http://game.ali213.net/forumdisplay.php?fid=264")).toBeNull();
		expect(
			rewriteLegacyInternalHref("https://bbs.tongji.net.evil.com/viewthread.php?tid=1"),
		).toBeNull();
		expect(
			rewriteLegacyInternalHref("https://evil.com/bbs.tongji.net/viewthread.php?tid=1"),
		).toBeNull();
		expect(rewriteLegacyInternalHref("http://bbs.tongji.net:8080/viewthread.php?tid=1")).toBeNull();
		expect(
			rewriteLegacyInternalHref("http://user:pass@bbs.tongji.net/viewthread.php?tid=1"),
		).toBeNull();
	});

	it("rejects protocol-relative, control chars, backslashes, dangerous schemes, and oversized URLs", () => {
		expect(rewriteLegacyInternalHref("//bbs.tongji.net/viewthread.php?tid=1")).toBeNull();
		expect(rewriteLegacyInternalHref("//evil.com/viewthread.php?tid=1")).toBeNull();
		expect(rewriteLegacyInternalHref("javascript:alert(1)")).toBeNull();
		expect(rewriteLegacyInternalHref("data:text/html,viewthread.php?tid=1")).toBeNull();
		expect(
			rewriteLegacyInternalHref("http://bbs.tongji.net/viewthread.php?tid=1\r\nLocation: //evil"),
		).toBeNull();
		expect(
			rewriteLegacyInternalHref("http://bbs.tongji.net\\@evil.com/viewthread.php?tid=1"),
		).toBeNull();
		expect(
			rewriteLegacyInternalHref(
				`http://bbs.tongji.net/viewthread.php?tid=1&pad=${"a".repeat(MAX_LEGACY_URL_LENGTH)}`,
			),
		).toBeNull();
	});

	it("rejects oversized page numbers and oversized IDs", () => {
		expect(
			rewriteLegacyInternalHref("http://bbs.tongji.net/viewthread.php?tid=9999999999999"),
		).toBeNull();
		expect(
			rewriteLegacyInternalHref("http://bbs.tongji.net/viewthread.php?tid=671274&page=99999999"),
		).toBe("/threads/671274");
		expect(
			rewriteLegacyInternalHref("http://bbs.tongji.net/viewthread.php?tid=671274#pid9999999999999"),
		).toBe("/threads/671274");
	});
});
