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
	it.each([
		["1", 1],
		["8729611", 8729611],
		["999999999999", 999999999999],
	])("accepts positive integer %s -> %d", (raw, expected) => {
		expect(parseStrictPositiveId(raw)).toBe(expected);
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
		"1000000000000",
		"99999999999999999999",
	])("rejects invalid id %o", (raw) => {
		expect(parseStrictPositiveId(raw)).toBeNull();
	});
});

describe("parseLegacyPidHash", () => {
	it.each([
		["#pid8729611", 8729611],
		["#PID42", 42],
		["#post-8729611", 8729611],
	])("extracts pid from %s -> %d", (hash, expected) => {
		expect(parseLegacyPidHash(hash)).toBe(expected);
	});

	it.each(["", "#", "#pid0", "#pid01", "#pid-5", "#pidabc", "#pid9999999999999", "#lastpost"])(
		"rejects invalid hash %s",
		(hash) => {
			expect(parseLegacyPidHash(hash)).toBeNull();
		},
	);
});

describe("resolveLegacyDiscuzPath", () => {
	it.each([
		["/viewthread.php?tid=671274&page=17&fromuid=75110", { destination: "/threads/671274/17" }],
		["/viewthread.php?tid=671274&page=1", { destination: "/threads/671274" }],
		["/viewthread.php?tid=671274&highlight=%2B%B5%AD", { destination: "/threads/671274" }],
		[
			"/viewthread.php?tid=671274&fid=150&page=2",
			{ destination: "/threads/671274/2?returnTo=%2Fforums%2F150" },
		],
		[
			"/viewthread.php?tid=671274&page=17&fromuid=75110#pid8729611",
			{ destination: "/posts/8729611?tid=671274", status: 302 },
			{ allowFragmentPid: true },
		],
		[
			"/viewthread.php?tid=671274&pid=8729611",
			{ destination: "/posts/8729611?tid=671274", status: 302 },
		],
		["/forumdisplay.php?fid=228", { destination: "/forums/228" }],
		["/forumdisplay.php?fid=228&page=3&filter=digest", { destination: "/forums/228/3" }],
		[
			"/redirect.php?goto=findpost&pid=7095419&ptid=482718",
			{ destination: "/posts/7095419?tid=482718", status: 302 },
		],
		["/redirect.php?goto=findpost&pid=7095419", { destination: "/posts/7095419", status: 302 }],
		[
			"/forum.php?mod=redirect&goto=findpost&pid=9121951&ptid=809947",
			{ destination: "/posts/9121951?tid=809947", status: 302 },
		],
		[
			"/redirect.php?tid=671274&goto=lastpost",
			{ destination: "/threads/671274?last=1", status: 302 },
		],
		[
			"/forum.php?mod=redirect&goto=newpost&tid=671274",
			{ destination: "/threads/671274?last=1", status: 302 },
		],
		["/space-uid-157812.html", { destination: "/users/157812" }],
		["/profile-uid-40233.html", { destination: "/users/40233" }],
		["/space.php?uid=157812", { destination: "/users/157812" }],
		["/home.php?mod=space&uid=157812&do=profile", { destination: "/users/157812" }],
		[
			"/frame.php?frameon=yes&referer=http%3A//bbs.tongji.net/thread-481468-1-1.html",
			{ destination: "/threads/481468" },
		],
		[
			"/frame.php?frameon=yes&referer=http%3A//bbs.tongji.net/viewthread.php%3Ftid%3D671274%26page%3D2",
			{ destination: "/threads/671274/2" },
		],
	])("resolves %s", (path, expected, opts?) => {
		expect(resolveLegacyDiscuzPath(u(path), opts)).toEqual(expected);
	});

	it.each([
		"/forumdisplay.php?fid=0",
		"/space-uid-0.html",
		"/frame.php?referer=https%3A//evil.com/thread-1-1-1.html",
		"/frame.php?referer=https%3A//bbs.tongji.net%40evil.com/thread-1-1-1.html",
		"/frame.php?referer=http%3A//bbs.tongji.net/arbitrary-path",
		"/frame.php?referer=http%3A//bbs.tongji.net/frame.php%3Freferer%3Dhttp%253A//bbs.tongji.net/thread-1-1-1.html",
		"/frame.php?referer=javascript%3Aalert(1)",
		"/index.php?prog=topic::flat&tid=38894",
	])("rejects invalid, open-redirect, recursive, or legacy non-Discuz path: %s", (path) => {
		expect(resolveLegacyDiscuzPath(u(path))).toBeNull();
	});
});

describe("rewriteLegacyInternalHref", () => {
	it.each([
		[
			"http://bbs.tongji.net/viewthread.php?tid=671274&page=17&fromuid=75110#pid8729611",
			"/posts/8729611?tid=671274",
		],
		[
			"http://bbs.tongji.net/redirect.php?goto=findpost&pid=7095419&ptid=482718",
			"/posts/7095419?tid=482718",
		],
		["forum.php?mod=redirect&goto=findpost&pid=9121951&ptid=809947", "/posts/9121951?tid=809947"],
		["http://bbs.tongji.net/thread-63879-1-1.html", "/threads/63879"],
		["http://bbs.tongji.net/thread-63879-3-1.html#pid12345", "/posts/12345?tid=63879"],
		["http://bbs.tongji.net/forum-140-2.html", "/forums/140/2"],
		["http://bbs.tongji.net/space-uid-157812.html", "/users/157812"],
		["http://bbs.tongji.net/viewthread.php?tid=671274&page=99999999", "/threads/671274"],
		["http://bbs.tongji.net/viewthread.php?tid=671274#pid9999999999999", "/threads/671274"],
	])("rewrites internal link %s -> %s", (href, expected) => {
		expect(rewriteLegacyInternalHref(href)).toBe(expected);
	});

	it.each([
		"http://bbs.db.kingsoft.com/viewthread.php?tid=557197",
		"http://game.ali213.net/forumdisplay.php?fid=264",
		"https://bbs.tongji.net.evil.com/viewthread.php?tid=1",
		"https://evil.com/bbs.tongji.net/viewthread.php?tid=1",
		"http://bbs.tongji.net:8080/viewthread.php?tid=1",
		"http://user:pass@bbs.tongji.net/viewthread.php?tid=1",
		"//bbs.tongji.net/viewthread.php?tid=1",
		"//evil.com/viewthread.php?tid=1",
		"javascript:alert(1)",
		"data:text/html,viewthread.php?tid=1",
		"http://bbs.tongji.net/viewthread.php?tid=1\r\nLocation: //evil",
		"http://bbs.tongji.net\\@evil.com/viewthread.php?tid=1",
		`http://bbs.tongji.net/viewthread.php?tid=1&pad=${"a".repeat(MAX_LEGACY_URL_LENGTH)}`,
		"http://bbs.tongji.net/viewthread.php?tid=9999999999999",
	])("rejects external, unsafe, malformed, or oversized href %#", (href) => {
		expect(rewriteLegacyInternalHref(href)).toBeNull();
	});
});
