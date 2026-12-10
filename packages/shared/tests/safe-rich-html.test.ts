import { describe, expect, it } from "vitest";
import {
	sanitizeRichHtmlWithStats as sanitizeForumAnnouncement,
	sanitizeRichHtml,
} from "../src/safe-rich-html";

const san = (html: string) => sanitizeForumAnnouncement(html).html;

describe("sanitizeForumAnnouncement — Req 1: dangerous tags wholesale removed", () => {
	it.each([
		['hi<script>alert("x")</script>bye', "hibye"],
		["a<style>body{color:red}</style>b", "ab"],
		['<iframe src="evil.com"></iframe>ok', "ok"],
		["<object>x</object>ok", "ok"],
		["<embed>x</embed>ok", "ok"],
		["<form>x</form>ok", "ok"],
		["<base>x</base>ok", "ok"],
		["<meta>x</meta>ok", "ok"],
		["<link>x</link>ok", "ok"],
		["<svg><g/></svg>ok", "ok"],
		["<math><mi/></math>ok", "ok"],
		["a<!--[if IE]><script>x</script><![endif]-->b", "ab"],
		["x<![CDATA[<script>y</script>]]>z", "xz"],
		["<!DOCTYPE html>hi", "hi"],
		["<?xml version='1.0'?>hi", "hi"],
	])("removes dangerous tag/markup %#", (input, expected) => {
		expect(san(input)).toBe(expected);
	});

	it("counts dropped tags in stats", () => {
		const { stats } = sanitizeForumAnnouncement("<script>x</script><iframe></iframe><div>y</div>");
		expect(stats.droppedTags).toMatchObject({ script: 1, iframe: 1, div: 1 });
	});
});

describe("sanitizeForumAnnouncement — Req 2: on* event handlers removed", () => {
	it("removes inline, img, and uppercase event handlers", () => {
		const p = san('<p onclick="x()">hi</p><a href="/x" onmouseover="y()">l</a>');
		expect(p).not.toContain("onclick");
		expect(p).not.toContain("onmouseover");
		expect(p).toContain("<p>hi</p>");

		const img = san('<img src="/x.png" onerror="alert(1)" alt="cat" />');
		expect(img).not.toContain("onerror");
		expect(img).not.toContain("alert");
		expect(img).toContain('src="/x.png"');
		expect(img).toContain('alt="cat"');

		expect(san('<p ONCLICK="x()">hi</p>')).not.toMatch(/onclick/i);
	});
});

describe("sanitizeForumAnnouncement — Req 3: URL scheme allowlist", () => {
	it.each(["http://x.com", "https://x.com", "mailto:a@b.com", "/forums/306"])(
		"accepts safe URL scheme: %s",
		(url) => {
			expect(san(`<a href="${url}">l</a>`)).toContain(`href="${url}"`);
		},
	);

	it("rejects javascript: and data: schemes and counts dropped URLs", () => {
		const js = sanitizeForumAnnouncement('<a href="javascript:alert(1)">l</a>');
		expect(js.html).not.toContain("javascript");
		expect(js.html).not.toContain("<a");
		expect(js.stats.droppedUrls).toBe(1);

		expect(san('<a href="data:text/html,<script>x</script>">l</a>')).not.toContain("data:");
		expect(san('<img src="data:image/png;base64,xxx" />')).toBe("");
	});

	it.each([
		"vbscript:msgbox(1)",
		"file:///etc/passwd",
		"ftp://x.com",
		"#frag",
		"//x.com",
		"&#x6a;avascript:alert(1)",
		"&#106;avascript:alert(1)",
		"java&Tab;script:alert(1)",
		"java&#9;script:alert(1)",
		"JaVaScRiPt:x",
		"JAVASCRIPT:x",
		`java${String.fromCharCode(0)}script:x`,
		"java\tscript:x",
		"  javascript:x",
		"foo.html",
	])("rejects unsafe/obfuscated href %#", (url) => {
		expect(san(`<a href="${url}">l</a>`)).not.toContain("<a");
	});
});

describe("sanitizeForumAnnouncement — Req 4: img only safe attrs, no style", () => {
	it("keeps safe attrs and percent sizes, drops disallowed or invalid attrs", () => {
		const basic = san('<img src="/x.png" alt="cat" width="100" height="50" />');
		for (const s of ['src="/x.png"', 'alt="cat"', 'width="100"', 'height="50"']) {
			expect(basic).toContain(s);
		}

		const pct = san('<img src="/x.png" width="50%" height="100%" />');
		expect(pct).toContain('width="50%"');
		expect(pct).toContain('height="100%"');

		const styled = san('<img src="/x.png" style="background:url(javascript:x)" />');
		expect(styled).not.toContain("style");
		expect(styled).not.toContain("javascript");

		const extra = san('<img src="/x.png" class="c" id="i" data-x="y" aria-label="z" />');
		for (const s of ["class", 'id="i"', "data-", "aria-"]) expect(extra).not.toContain(s);

		const badSize = san('<img src="/x.png" width="100px" height="javascript:x" />');
		expect(badSize).not.toContain("width=");
		expect(badSize).not.toContain("height=");

		expect(san('<img alt="cat" />')).toBe("");
		expect(san('<img src="data:image/png;base64,xxx" />')).toBe("");
	});
});

describe("sanitizeForumAnnouncement — Req 5: font color whitelisted", () => {
	it.each(["red", "DarkOrange", "#fff", "#FF8040"])("accepts safe font color: %s", (color) => {
		expect(san(`<font color="${color}">x</font>`)).toContain(`color="${color}"`);
	});

	it.each(["expression(alert(1))", "url(javascript:x)", "rgb(255,0,0)", "#xyz", "#ff"])(
		"rejects unsafe/malformed font color: %s",
		(color) => {
			expect(san(`<font color="${color}">x</font>`)).not.toContain("color");
		},
	);

	it("drops font size attribute", () => {
		const html = san('<font color="red" size="7">x</font>');
		expect(html).toContain('color="red"');
		expect(html).not.toContain("size");
	});
});

describe("sanitizeForumAnnouncement — Req 6: anchor hardening", () => {
	it("forces rel/target, overrides user-supplied values, and drops unsafe href", () => {
		const plain = san('<a href="https://x.com">l</a>');
		expect(plain).toContain('rel="nofollow noopener"');
		expect(plain).toContain('target="_blank"');

		const overridden = san('<a href="https://x.com" rel="dofollow" target="_self">l</a>');
		expect(overridden).toContain('rel="nofollow noopener"');
		expect(overridden).toContain('target="_blank"');
		expect(overridden).not.toContain("dofollow");
		expect(overridden).not.toContain("_self");
		expect(overridden.match(/rel=/g)?.length).toBe(1);
		expect(overridden.match(/target=/g)?.length).toBe(1);

		const unsafe = san('<a href="javascript:x">link</a>');
		expect(unsafe).toBe("link");
		expect(unsafe).not.toContain("<a");
	});
});

describe("sanitizeForumAnnouncement — control chars, escaping, entities, and tag boundaries", () => {
	it("strips NUL, keeps tabs/newlines, and escapes text and attribute quotes", () => {
		const nul = sanitizeForumAnnouncement(`hello${String.fromCharCode(0)} world`);
		expect(nul.html).toBe("hello world");
		expect(nul.stats.nulRemoved).toBe(1);

		expect(san("abc\td\ne\rf")).toBe("abc\td\ne\rf");
		expect(san("a < b && c > d")).toBe("a &lt; b &amp;&amp; c &gt; d");
		expect(san('<a href="/x" title=\'a"b\'>l</a>')).toContain('title="a&quot;b"');
	});

	it("round-trips entities without double-escaping and blocks entity-encoded XSS", () => {
		const href = san('<a href="http://x.test/?a=1&amp;b=2">x</a>');
		expect(href).toContain('href="http://x.test/?a=1&amp;b=2"');
		expect(href).not.toContain("amp;amp;");

		const nbsp = san("foo&nbsp;bar");
		expect(nbsp).toBe("foo\u00a0bar");
		expect(nbsp).not.toContain("&nbsp;");
		expect(nbsp).not.toContain("&amp;nbsp;");

		const entities = san("a &amp; b &lt; c &gt; d");
		expect(entities).toBe("a &amp; b &lt; c &gt; d");
		expect(san(entities)).toBe(entities);

		for (const payload of [
			'<a href="&amp;#106;avascript:alert(1)">x</a>',
			'<a href="&#106;avascript:alert(1)">x</a>',
		]) {
			const out = san(payload);
			expect(out).not.toContain("javascript");
			expect(out).not.toContain("alert");
		}

		const textTag = san("foo &lt;script&gt;bar");
		expect(textTag).toBe("foo &lt;script&gt;bar");
		expect(textTag).not.toMatch(/<script/i);
	});

	it("handles `>` inside quoted attribute values on anchors and images", () => {
		const anchor = san('<a href="https://x.com" title="a>b">x</a>');
		expect(anchor).toContain('href="https://x.com"');
		expect(anchor).toContain('title="a&gt;b"');
		expect(anchor).toContain(">x</a>");
		expect(anchor).not.toContain("b&quot;");
		expect(anchor).not.toMatch(/b"&gt;/);

		expect(san('<img src="https://x.com/a>b.png" alt="x>y" width="10">')).toBe(
			'<img src="https://x.com/a&gt;b.png" alt="x&gt;y" width="10" />',
		);
	});
});

describe("sanitizeForumAnnouncement — structure and sanitizeRichHtml", () => {
	it("preserves allowed structural/inline tags and strips unknown wrapper tags", () => {
		const structural = san("<p>hi<br/></p><ul><li>a</li></ul><ol><li>b</li></ol><span>c</span>");
		for (const s of ["<p>", "<br />", "<ul>", "<li>a</li>", "<ol>", "<span>c</span>"]) {
			expect(structural).toContain(s);
		}
		expect(san("<strong>a</strong><em>b</em><b>c</b><i>d</i><u>e</u>")).toBe(
			"<strong>a</strong><em>b</em><b>c</b><i>d</i><u>e</u>",
		);
		expect(san("<div>hello</div>")).toBe("hello");
	});

	it.each([
		'<a href="http://x.test/?a=1&amp;b=2" title="A&amp;B">x&nbsp;y &lt;tag&gt;</a>',
		'<p>Welcome <a href="/f/306">Jiading</a></p>',
		'<script>x</script><img src="/x.png" />',
		'<font color="red">hot</font>',
	])("is idempotent %#", (input) => {
		const once = san(input);
		expect(san(once)).toBe(once);
	});

	it("preserves Chinese text and real-world legacy fid=306 payload", () => {
		const cn = san('<p>嘉定新风欢迎你，嘉定妖风也醉人 || 座位虽少 <a href="/r/x">取之有道</a></p>');
		for (const s of ["嘉定新风欢迎你", 'href="/r/x"', "取之有道"]) expect(cn).toContain(s);

		const legacy = san(
			'<p><font color="#FF8040">嘉定新风欢迎你</font>，嘉定妖风也醉人 || 座位虽少 <strong>取之有道</strong>' +
				' 本版对<a href="https://example.com/rules" rel="nofollow">谴责占座行为</a>的人身攻击不予制止</p>',
		);
		for (const s of [
			"嘉定新风欢迎你",
			'color="#FF8040"',
			"<strong>取之有道</strong>",
			'href="https://example.com/rules"',
			'rel="nofollow noopener"',
			'target="_blank"',
		]) {
			expect(legacy).toContain(s);
		}
	});

	it("sanitizeRichHtml handles null/undefined/empty and strips active tags", () => {
		expect(sanitizeRichHtml(null)).toBe("");
		expect(sanitizeRichHtml(undefined)).toBe("");
		expect(sanitizeRichHtml("")).toBe("");
		expect(sanitizeRichHtml("<p>hi</p><script>x</script>")).toBe("<p>hi</p>");
	});
});
