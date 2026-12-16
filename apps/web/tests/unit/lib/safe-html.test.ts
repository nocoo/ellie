import { describe, expect, test } from "vitest";
import { sanitizeInlineHtml } from "@/lib/safe-html";

describe("sanitizeInlineHtml", () => {
	test("returns empty string for null/undefined/empty", () => {
		expect(sanitizeInlineHtml(null)).toBe("");
		expect(sanitizeInlineHtml(undefined)).toBe("");
		expect(sanitizeInlineHtml("")).toBe("");
	});

	test("passes plain text through unchanged", () => {
		expect(sanitizeInlineHtml("Hello world")).toBe("Hello world");
	});

	test("preserves HTML entities", () => {
		expect(sanitizeInlineHtml("&amp; &lt; &gt;")).toBe("&amp; &lt; &gt;");
	});

	test("keeps <strong> tags", () => {
		expect(sanitizeInlineHtml("<strong>bold</strong>")).toBe("<strong>bold</strong>");
	});

	test("keeps <b>, <em>, <i>, <u>, <s> tags", () => {
		expect(sanitizeInlineHtml("<b>b</b><em>em</em><i>i</i><u>u</u><s>s</s>")).toBe(
			"<b>b</b><em>em</em><i>i</i><u>u</u><s>s</s>",
		);
	});

	test("keeps <br> tags", () => {
		expect(sanitizeInlineHtml("line1<br>line2")).toBe("line1<br />line2");
		expect(sanitizeInlineHtml("line1<br/>line2")).toBe("line1<br />line2");
		expect(sanitizeInlineHtml("line1<br />line2")).toBe("line1<br />line2");
	});

	test("keeps <font color> with safe color attribute", () => {
		expect(sanitizeInlineHtml('<font color="red">text</font>')).toBe(
			'<font color="red">text</font>',
		);
		expect(sanitizeInlineHtml('<font color="#ff0000">text</font>')).toBe(
			'<font color="#ff0000">text</font>',
		);
		expect(sanitizeInlineHtml('<font color="rgb(255, 0, 0)">ok</font>')).toBe(
			'<font color="rgb(255, 0, 0)">ok</font>',
		);
		expect(sanitizeInlineHtml('<font color="red;background:url(x)">x</font>')).toBe(
			"<font>x</font>",
		);
	});

	test("keeps <span style='color: ...'> for color styling", () => {
		expect(sanitizeInlineHtml('<span style="color: red">text</span>')).toMatch(
			/^<span style="color:\s*red;?">text<\/span>$/,
		);
		expect(sanitizeInlineHtml('<span style="color: #f00;">text</span>')).toMatch(
			/^<span style="color:\s*#f00;?">text<\/span>$/,
		);
	});

	test("keeps <a> with href, adds rel and target", () => {
		const result = sanitizeInlineHtml('<a href="https://example.com">link</a>');
		expect(result).toContain('href="https://example.com"');
		expect(result).toContain("noopener");
		expect(result).toContain('target="_blank"');
		expect(result).toContain("link</a>");
	});

	test("keeps <a> with existing rel and target and enforces noopener on _blank", () => {
		const selfResult = sanitizeInlineHtml('<a href="/foo" rel="noopener" target="_self">link</a>');
		expect(selfResult).toContain('href="/foo"');
		expect(selfResult).toContain('rel="noopener"');
		expect(selfResult).toContain('target="_self"');

		const blankResult = sanitizeInlineHtml(
			'<a href="https://example.com" target="_blank" rel="opener">x</a>',
		);
		expect(blankResult).toContain('target="_blank"');
		expect(blankResult).toContain("noopener");
	});

	test("handles forum description with mixed HTML", () => {
		const input = "同济之痒 <strong>[同济建设]</strong>同济人，同济事，同济快讯一览无遗。";
		const result = sanitizeInlineHtml(input);
		expect(result).toBe("同济之痒 <strong>[同济建设]</strong>同济人，同济事，同济快讯一览无遗。");
	});

	test("drops <script> tags and their content", () => {
		expect(sanitizeInlineHtml("<script>alert(1)</script>")).toBe("");
	});

	test("strips <img> tags", () => {
		expect(sanitizeInlineHtml('<img src="x.jpg" onerror="alert(1)">')).toBe("");
	});

	test("strips <div>, <p>, <h1> and other block tags", () => {
		expect(sanitizeInlineHtml("<div>text</div>")).toBe("text");
		expect(sanitizeInlineHtml("<p>paragraph</p>")).toBe("paragraph");
		expect(sanitizeInlineHtml("<h1>heading</h1>")).toBe("heading");
	});

	test("strips <iframe> tags", () => {
		expect(sanitizeInlineHtml('<iframe src="evil.html"></iframe>')).toBe("");
	});

	test("strips non-whitelisted attributes from allowed tags", () => {
		expect(sanitizeInlineHtml('<strong onclick="alert(1)">text</strong>')).toBe(
			"<strong>text</strong>",
		);
	});

	test("strips non-color attributes from <font>", () => {
		expect(sanitizeInlineHtml('<font face="Arial" color="red">text</font>')).toBe(
			'<font color="red">text</font>',
		);
	});

	test("strips unsafe style properties from <span>", () => {
		expect(sanitizeInlineHtml('<span style="background: url(evil)">text</span>')).toBe(
			"<span>text</span>",
		);
	});

	test("blocks javascript:, data:, vbscript:, and protocol-relative URLs in href", () => {
		expect(sanitizeInlineHtml('<a href="javascript:alert(1)">xss</a>')).not.toContain("href=");
		expect(
			sanitizeInlineHtml('<a href="data:text/html,<script>alert(1)</script>">xss</a>'),
		).not.toContain("href=");
		expect(sanitizeInlineHtml('<a href="vbscript:alert(1)">xss</a>')).not.toContain("href=");
		expect(sanitizeInlineHtml('<a href="//evil.com/x">x</a>')).not.toContain("href=");
	});

	test("blocks nested-tag and control/entity XSS bypass attempts", () => {
		const nestedScript = sanitizeInlineHtml("<<script>script>alert(1)<</script>/script>");
		expect(nestedScript).not.toContain("<script");

		const nestedImg = sanitizeInlineHtml("<<div>img src=x onerror=alert(1)>");
		expect(nestedImg).not.toContain("<img");

		expect(sanitizeInlineHtml('<a href="java\tscript:alert(1)">xss</a>')).not.toContain("href=");
		expect(sanitizeInlineHtml('<a href="\x01javascript:alert(1)">xss</a>')).not.toContain("href=");
		expect(sanitizeInlineHtml('<a href="&#x6a;avascript:alert(1)">xss</a>')).not.toContain("href=");
	});

	test("escapes double quotes in single-quoted attribute values", () => {
		const result = sanitizeInlineHtml(`<a title='x" onclick="alert(1)' href="/">x</a>`);
		expect(result).not.toMatch(/"\s+onclick\s*=/);
		expect(result).toContain('title="x&quot; onclick=&quot;alert(1)"');
	});

	test("escapes & and quotes in attribute values", () => {
		const result = sanitizeInlineHtml(`<a title='a&b"c' href="/">x</a>`);
		expect(result).toContain('title="a&amp;b&quot;c"');
	});

	test("escapes quotes in font color attribute", () => {
		const result = sanitizeInlineHtml(`<font color='red" onerror="alert(1)'>x</font>`);
		expect(result).not.toMatch(/"\s+onerror\s*=/);
		expect(result).toBe("<font>x</font>");
	});

	test("escapes quotes in href attribute", () => {
		const result = sanitizeInlineHtml(`<a href='/safe" onclick="alert(1)'>x</a>`);
		expect(result).not.toMatch(/"\s+onclick\s*=/);
		expect(result).toContain("&quot;");
	});
});
