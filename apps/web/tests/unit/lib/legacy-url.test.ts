import { describe, expect, it } from "vitest";
import { resolveLegacyDiscuzRedirect } from "@/lib/legacy-url";

const u = (path: string) => new URL(path, "https://example.com");

function expectRedirect(path: string, destination: string | null) {
	expect(resolveLegacyDiscuzRedirect(u(path))).toEqual(
		destination === null ? null : { destination },
	);
}

describe("resolveLegacyDiscuzRedirect", () => {
	it.each<[string, string | null]>([
		// A: /forum-:fid-:page.html
		["/forum-306-1.html", "/forums/306"],
		["/forum-306-3.html", "/forums/306/3"],
		["/forum-306-0.html", "/forums/306"],
		["/forum-abc-1.html", null],
		["/forum-306-1.htm", null],

		// B: /thread-:tid-:page-:extra.html (extra never becomes returnTo)
		["/thread-276060-1-1.html", "/threads/276060"],
		["/thread-276060-3-999.html", "/threads/276060/3"],
		["/thread-276060-1.html", null],

		// C: /forum.php?mod=forumdisplay
		["/forum.php?mod=forumdisplay&fid=134", "/forums/134"],
		["/forum.php?mod=forumdisplay&fid=134&page=1", "/forums/134"],
		["/forum.php?mod=forumdisplay&fid=134&page=4", "/forums/134/4"],
		[
			"/forum.php?mod=forumdisplay&fid=134&page=2&mobile=2&from=portal&fromuid=99&typeId=11",
			"/forums/134/2",
		],
		["/forum.php?mod=forumdisplay", null],
		["/forum.php?mod=forumdisplay&fid=0", null],

		// D: /forum.php?mod=viewthread
		["/forum.php?mod=viewthread&tid=923066", "/threads/923066"],
		["/forum.php?mod=viewthread&tid=923066&page=2", "/threads/923066/2"],
		[
			"/forum.php?mod=viewthread&tid=923066&page=2&fid=306",
			"/threads/923066/2?returnTo=%2Fforums%2F306",
		],
		["/forum.php?mod=viewthread&tid=923066&fid=306", "/threads/923066?returnTo=%2Fforums%2F306"],
		["/forum.php?mod=viewthread&tid=923066&fid=0", "/threads/923066"],
		["/forum.php?mod=viewthread&tid=923066&fid=-5", "/threads/923066"],
		["/forum.php?mod=viewthread&tid=923066&extra=page%3D1", "/threads/923066"],
		[
			"/forum.php?mod=viewthread&tid=923066&page=2&fid=306&mobile=2&from=portal&fromuid=99",
			"/threads/923066/2?returnTo=%2Fforums%2F306",
		],
		["/forum.php?mod=other&fid=1", null],
		["/forum.php?mod=viewthread", null],

		// E: /forums/:fid?page=N
		["/forums/306?page=2", "/forums/306/2"],
		["/forums/306?page=1", "/forums/306"],
		["/forums/306/?page=2", "/forums/306/2"],
		["/forums/306", null],
		["/forums/306?page=abc", "/forums/306"],
		["/forums/306?page=2&typeId=11", "/forums/306/2?typeId=11"],
		["/forums/306?page=1&typeId=11", "/forums/306?typeId=11"],
		["/forums/306?page=2&mobile=2&from=portal&fromuid=99&evil=1", "/forums/306/2"],
		["/forums/306?page=2&typeId=0", "/forums/306/2"],
		["/forums/306?page=2&typeId=-3", "/forums/306/2"],
		["/forums/306?page=2&typeId=01", "/forums/306/2"],
		["/forums/306?page=2&typeId=abc", "/forums/306/2"],
		["/forums/306?page=2&typeId=", "/forums/306/2"],

		// F: /threads/:tid?page=N
		["/threads/923066?page=2", "/threads/923066/2"],
		["/threads/923066?page=1", "/threads/923066"],
		["/threads/923066", null],
		[
			"/threads/923066?page=2&returnTo=%2Fforums%2F306",
			"/threads/923066/2?returnTo=%2Fforums%2F306",
		],
		["/threads/923066?page=1&returnTo=%2Fforums%2F306", "/threads/923066?returnTo=%2Fforums%2F306"],
		[
			"/threads/923066?page=2&returnTo=%2Fforums%2F306%2F3",
			"/threads/923066/2?returnTo=%2Fforums%2F306%2F3",
		],
		["/threads/923066?page=2&returnTo=%2Fadmin%2Fusers", "/threads/923066/2"],
		["/threads/923066?page=2&returnTo=https%3A%2F%2Fevil.com%2Fx", "/threads/923066/2"],
		["/threads/923066?page=2&returnTo=%2Fforums%2F306%2F1", "/threads/923066/2"],
		["/threads/923066?page=2&returnTo=%2Fforums%2F306%3Fa%3D1", "/threads/923066/2"],
		["/threads/923066?page=2&returnTo=%2Fforums%2F306%23top", "/threads/923066/2"],
		["/threads/923066?page=2&returnTo=%2Fforums%2F306%2F2%2Fextra", "/threads/923066/2"],
		["/threads/923066?page=2&returnTo=%2Fforums%2F%2F", "/threads/923066/2"],
		["/threads/923066?page=2&cursor=deadbeef&direction=next&last=1&evil=1", "/threads/923066/2"],

		// G: /forums/:fid/1 -> bare
		["/forums/306/1", "/forums/306"],
		["/forums/306/2", null],
		["/forums/306/10", null],
		["/forums/306/abc", null],
		["/forums/306/01", null],
		["/forums/306/1?typeId=11", "/forums/306?typeId=11"],
		["/forums/306/1?evil=x&mobile=2&fromuid=99", "/forums/306"],
		["/forums/306/1?typeId=0", "/forums/306"],

		// H: /threads/:tid/1 -> bare
		["/threads/923066/1", "/threads/923066"],
		["/threads/923066/2", null],
		["/threads/923066/1?returnTo=%2Fforums%2F306", "/threads/923066?returnTo=%2Fforums%2F306"],
		["/threads/923066/1?returnTo=%2Fadmin%2Fusers", "/threads/923066"],
		["/threads/923066/1?cursor=abc&direction=next&last=1&evil=1", "/threads/923066"],

		// Defensive ID validation & non-matching paths
		["/forums/0?page=2", null],
		["/forums/012?page=2", null],
		["/threads/0?page=2", null],
		["/threads/012?page=2", null],
		["/forums/0/1", null],
		["/forums/012/1", null],
		["/threads/0/1", null],
		["/threads/012/1", null],
		["/", null],
		["/login", null],
		["/users/123", null],
		["/threads/new", null],
		["/forum.php", null],
		["/forum.php?mod=portal", null],
		["/threads/923066/3", null],
		["/forums/306/4", null],
	])("%s -> %s", (path, expected) => {
		expectRedirect(path, expected);
	});
});
