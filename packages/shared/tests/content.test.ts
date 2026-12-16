import { describe, expect, it } from "vitest";
import {
	cleanupCETagParser,
	cleanupLegacyBBCode,
	renderContent,
	rewriteLegacyUrls,
	sanitizeInlineHtml,
	transformEditNotices,
} from "../src/content";

describe("transformEditNotices", () => {
	it.each([
		[
			"[i=s] 本帖最后由 张三 于 2024-5-18 14:30 编辑 </em>\n\n正文内容",
			["本帖最后由 张三 于 2024-5-18 14:30 编辑", "正文内容"],
			["[i=s]", "</em>"],
		],
		[
			"[i=s] 本帖最后由 李四 于 2023-12-1 09:15 编辑 [/i]\n\n内容",
			["本帖最后由 李四 于 2023-12-1 09:15 编辑"],
			["[i=s]", "[/i]"],
		],
		[
			"[i=s] 本帖最后由 VIDEOJEFF 于 2025-4-24 11:53 编辑 </em>",
			["VIDEOJEFF", "2025-4-24 11:53"],
			["[i=s]", "</em>"],
		],
	])("transforms edit notice %#", (input, expected, forbidden) => {
		const result = transformEditNotices(input);
		expect(result).toContain('class="dz-edit-notice"');
		for (const s of expected) expect(result).toContain(s);
		for (const s of forbidden) expect(result).not.toContain(s);
	});

	it("escapes HTML in username and leaves non-matching content unchanged", () => {
		const xss = transformEditNotices(
			"[i=s] 本帖最后由 <script>alert(1)</script> 于 2024-1-1 00:00 编辑 </em>",
		);
		expect(xss).not.toContain("<script>");
		expect(xss).toContain("&lt;script&gt;");

		const plain = "普通帖子内容，没有编辑记录";
		expect(transformEditNotices(plain)).toBe(plain);
	});
});

describe("cleanupLegacyBBCode", () => {
	it.each([
		["[fly]打分呀！投票呀！[/fly]", "打分呀！投票呀！"],
		["[fly]第一行\n第二行[/fly]", "第一行\n第二行"],
		["[move]滚动文字[/move]", "滚动文字"],
		["[glow=200,red,2]发光文字[/glow]", "发光文字"],
		["[shadow=200,blue,left]阴影文字[/shadow]", "阴影文字"],
		["[align=center]居中文字[/align]", '<div style="text-align:center">居中文字</div>'],
		["[align=right]右对齐[/align]", '<div style="text-align:right">右对齐</div>'],
		["[align=left]左对齐[/align]", '<div style="text-align:left">左对齐</div>'],
		["[ALIGN=CENTER]居中[/ALIGN]", '<div style="text-align:center">居中</div>'],
		["[font=宋体]宋体文字[/font]", "宋体文字"],
		["[backcolor=yellow]高亮文字[/backcolor]", "高亮文字"],
		["[free]免费内容[/free]", "免费内容"],
		["[p=30, 2, left]段落内容[/p]", "段落内容"],
		["[float=left]左浮动内容[/float]", '<div style="float:left">左浮动内容</div>'],
		["[float=right]右浮动内容[/float]", '<div style="float:right">右浮动内容</div>'],
		["[i=s] 一些内容", "一些内容"],
		["编辑 </em> 更多内容", "编辑 更多内容"],
		["<em>斜体</em>正常文本", "<em>斜体</em>正常文本"],
		[
			"[fly]飞行[/fly]和[move]滚动[/move]和[align=center]居中[/align]",
			'飞行和滚动和<div style="text-align:center">居中</div>',
		],
	])("transforms legacy BBCode %#", (input, expected) => {
		expect(cleanupLegacyBBCode(input)).toBe(expected);
	});

	it.each([
		[
			'[COLOR=#000033]<font size="5"><strong>正文</strong>\n[color=black]内层[/color]</font>[/COLOR]',
			'<font size="5"><strong>正文</strong>\n内层</font>',
		],
		['<font size="5">前[/color]后[color=#000]末</font>', '<font size="5">前后末</font>'],
	])(
		"strips nested or orphan color BBCode while preserving surrounding HTML %#",
		(input, expected) => {
			expect(renderContent(input)).toBe(expected);
		},
	);

	it.each([
		["[hide]隐藏内容[/hide]", "[隐藏内容]"],
		["[hide=100]需要积分才能看的内容[/hide]", "[需要积分查看的隐藏内容]"],
	])("replaces [hide] tag with placeholder %#", (input, placeholder) => {
		const result = cleanupLegacyBBCode(input);
		expect(result).toContain('class="dz-hidden-content"');
		expect(result).toContain(placeholder);
		expect(result).not.toContain("[hide");
	});
});

describe("cleanupCETagParser", () => {
	it.each([
		[
			"&lt;!-- CETagParser ~color=#9932CC\n&lt;font color=&quot;#9932CC&quot;&gt;文字内容",
			"文字内容",
		],
		["内容&lt;!-- CETagParser ~/color\n&lt;/font&gt;", "内容"],
		["&lt;!-- CETagParser ~quote&gt;引用&lt;!-- CETagParser ~/quote&gt;", "引用"],
		["&lt;!-- CETagParser ~url&gt;链接", "链接"],
		["&lt;!-- CETagParser ~color=#9932CC\r\n&lt;font color=&quot;#9932CC&quot;&gt;紫色", "紫色"],
	])("removes CETagParser comment %#", (input, expected) => {
		expect(cleanupCETagParser(input)).toBe(expected);
	});
});

describe("rewriteLegacyUrls", () => {
	it.each([
		[
			'<img src="http://bbs.tongji.net/images/smiles/tounge_smile.gif">',
			'<img src="https://t.no.mt/static/image/smiley/default/tounge_smile.gif">',
		],
		[
			'<img src="https://bbs.tongji.net/images/smiles/smile.gif">',
			'<img src="https://t.no.mt/static/image/smiley/default/smile.gif">',
		],
		[
			'<img src="http://bbs.tongji.net/images/common/back.gif">',
			'<img src="https://t.no.mt/static/image/common/back.gif">',
		],
		[
			'<img src="http://bbs.tongji.net/images/smiles/a.gif"> text <img src="http://bbs.tongji.net/images/smiles/b.gif">',
			'<img src="https://t.no.mt/static/image/smiley/default/a.gif"> text <img src="https://t.no.mt/static/image/smiley/default/b.gif">',
		],
		['<img src="https://example.com/image.gif">', '<img src="https://example.com/image.gif">'],
	])("rewrites legacy asset URLs %#", (input, expected) => {
		expect(rewriteLegacyUrls(input)).toBe(expected);
	});
});

describe("renderContent", () => {
	it("returns empty, null, and undefined unchanged", () => {
		expect(renderContent("")).toBe("");
		// @ts-expect-error testing edge case
		expect(renderContent(null)).toBe(null);
		// @ts-expect-error testing edge case
		expect(renderContent(undefined)).toBe(undefined);
	});

	it("processes edit notices, BBCode, CETagParser, and smileys together", () => {
		const combined = renderContent(
			"[i=s] 本帖最后由 测试用户 于 2024-6-1 12:00 编辑 </em>\n\n[fly]飞行文字[/fly] :smile:",
		);
		expect(combined).toContain('class="dz-edit-notice"');
		expect(combined).toContain("测试用户");
		expect(combined).not.toContain("[fly]");
		expect(combined).toContain("飞行文字");
		expect(combined).toContain('<img src="');
		expect(combined).toContain('class="smiley"');

		const legacy = renderContent(
			`[i=s] 本帖最后由 蓝天月光 于 2012-11-20 09:37 编辑 </em>\n\n极其全面，上了一课,hehe\n&lt;!-- CETagParser ~color=#9932CC\n&lt;font color=&quot;#9932CC&quot;&gt;紫色文字&lt;!-- CETagParser ~/color\n&lt;/font&gt;`,
		);
		expect(legacy).toContain('class="dz-edit-notice"');
		expect(legacy).toContain("蓝天月光");
		expect(legacy).not.toContain("CETagParser");
		expect(legacy).toContain("紫色文字");
		expect(legacy).toContain("极其全面");
	});

	it("preserves line breaks, smiley-only content, nested BBCode, and mixed HTML", () => {
		const lines = renderContent("第一行\n第二行\r\n第三行");
		expect(lines).toContain("\n");
		expect(lines).toContain("\r\n");

		const smileys = renderContent(":smile: :biggrin: :cry:");
		expect(smileys).toContain('<img src="');
		expect((smileys.match(/class="smiley"/g) || []).length).toBe(3);

		expect(renderContent("[align=center][fly]居中飞行[/fly][/align]")).toBe(
			'<div style="text-align:center">居中飞行</div>',
		);

		const mixed = renderContent("<strong>粗体</strong>[fly]飞行[/fly]<em>斜体</em>");
		expect(mixed).toContain("<strong>粗体</strong>");
		expect(mixed).toContain("飞行");
		expect(mixed).toContain("<em>斜体</em>");
		expect(mixed).not.toContain("[fly]");
	});
});

describe("security", () => {
	it("escapes HTML in edit notice username", () => {
		const result = renderContent(
			"[i=s] 本帖最后由 <img src=x onerror=alert(1)> 于 2024-1-1 00:00 编辑 </em>",
		);
		expect(result).toContain("&lt;img");
		expect(result).toContain("&gt;");
		expect(result).not.toContain("<img src=x");
	});

	it.each([
		[
			'[align=center"><script>alert(1)</script><div style="text-align:center]test[/align]',
			"[align=",
		],
		["[align=center]<script>alert(1)</script>[/align]", 'style="text-align:center"'],
	])("sanitizes embedded scripts in malformed and valid align BBCode %#", (input, expected) => {
		const result = renderContent(input);
		expect(result).toContain(expected);
		expect(result).not.toContain("<script");
		expect(result).not.toContain("alert(1)");
	});

	it("removes active HTML while preserving post formatting and safe links without arbitrary CSS", () => {
		const active = renderContent(
			'<p>正文 &amp; <strong>粗体</strong></p><img src="/photo.jpg" onerror="alert(1)"><script>alert(1)</script><style>body{display:none}</style><iframe srcdoc="<script>alert(1)</script>"></iframe>',
		);
		expect(active).toContain("<p>正文 &amp; <strong>粗体</strong></p>");
		expect(active).toContain('src="/photo.jpg"');
		expect(active).not.toMatch(/onerror|script|style|iframe|alert\(1\)|display:none/);

		const styled = renderContent(
			'<div style="text-align:center;position:fixed;background-image:url(https://example.com/track)"><a href="https://example.com/?a=1&amp;b=2" target="_blank" rel="opener">链接</a></div>',
		);
		expect(styled).toContain('style="text-align:center"');
		expect(styled).toContain('href="https://example.com/?a=1&amp;b=2"');
		expect(styled).toContain('rel="nofollow noopener noreferrer"');
		expect(styled).not.toMatch(/position|background-image|track/);
	});

	it.each([
		"javascript:alert(1)",
		"java&#x09;script:alert(1)",
		"&#106;avascript:alert(1)",
		"data:text/html,evil",
		"vbscript:evil",
	])("removes unsafe URLs including entity/control obfuscation: %s", (url) => {
		const result = renderContent(`<a href="${url}">链接</a><img src="${url}">`);
		expect(result).toContain("链接");
		expect(result).not.toMatch(/\b(?:href|src)=/);
	});
});

describe("CETagParser legacy decode pipeline", () => {
	it.each([
		[
			"~size",
			"&lt;!-- CETagParser ~size=5\r\n&lt;font size=5&gt;大字&lt;!-- CETagParser ~/size\r\n&lt;/font&gt;",
			"大字",
			/<font[^>]*size="?5"?[^>]*>/,
		],
		[
			"~color",
			"&lt;!-- CETagParser ~color=#FF0000\r\n&lt;font color=&quot;#FF0000&quot;&gt;红色&lt;!-- CETagParser ~/color\r\n&lt;/font&gt;",
			"红色",
			/<font[^>]*color="?#FF0000"?[^>]*>/i,
		],
		[
			"~font",
			"&lt;!-- CETagParser ~font=Arial\r\n&lt;font face=&quot;Arial&quot;&gt;字体内容&lt;!-- CETagParser ~/font\r\n&lt;/font&gt;",
			"字体内容",
			null,
		],
		[
			"~url",
			"&lt;!-- CETagParser ~url=http://example.com\r\n&lt;a href=&quot;http://example.com&quot; target=&quot;_blank&quot;&gt;链接文字&lt;!-- CETagParser ~/url\r\n&lt;/a&gt;",
			"链接文字",
			/<a[^>]*href="?http:\/\/example\.com"?/i,
		],
		[
			"~email",
			"&lt;!-- CETagParser ~email=a@b.com\r\n&lt;a href=&quot;mailto:a@b.com&quot;&gt;给我发邮件&lt;!-- CETagParser ~/email\r\n&lt;/a&gt;",
			"给我发邮件",
			/<a[^>]*href="?mailto:a@b\.com"?/i,
		],
	])("decodes single-encoded %s tags safely", (_kind, input, text, tagPattern) => {
		const result = renderContent(input);
		if (tagPattern) expect(result).toMatch(tagPattern);
		expect(result).toContain(text);
		expect(result).not.toContain("CETagParser");
	});

	it.each([
		"&lt;!-- CETagParser ~size=3\r\n&lt;font size=3&gt;同样的内容&lt;!-- CETagParser ~/size\r\n&lt;/font&gt;",
		"&amp;lt;!-- CETagParser ~size=3\r\n&amp;lt;font size=3&amp;gt;同样的内容&amp;lt;!-- CETagParser ~/size\r\n&amp;lt;/font&amp;gt;",
		'<!-- CETagParser ~size=3\r\n<font size="3">同样的内容<!-- CETagParser ~/size\r\n</font>',
	])("treats single-encoded, double-encoded, and raw input equivalently %#", (input) => {
		const result = renderContent(input);
		expect(result).toContain("同样的内容");
		expect(result).toMatch(/<font[^>]*size="?3"?/);
		expect(result).not.toContain("CETagParser");
	});

	it.each([
		["&#60;!-- CETagParser ~size=4\r\n&#60;font size=4&#62;十进制&#60;/font&#62;", "十进制"],
		[
			"&#x3c;!-- CETagParser ~size=4\r\n&#x3c;font size=4&#x3e;十六进制&#x3c;/font&#x3e;",
			"十六进制",
		],
	])("decodes numeric entity refs %#", (input, text) => {
		const result = renderContent(input);
		expect(result).toContain(text);
		expect(result).not.toContain("CETagParser");
	});

	it("strips comment markers, preserves mixed/nested/unbalanced tags, and avoids blank gaps", () => {
		const multi = renderContent(
			"&lt;!-- CETagParser ~size=2\r\n&lt;font size=2&gt;A&lt;!-- CETagParser ~/size\r\n&lt;/font&gt;B&lt;!-- CETagParser ~color=#000\r\n&lt;font color=&quot;#000&quot;&gt;C&lt;!-- CETagParser ~/color\r\n&lt;/font&gt;",
		);
		expect(multi).not.toContain("CETagParser");
		expect(multi).not.toMatch(/<!--/);
		for (const s of ["A", "B", "C"]) expect(multi).toContain(s);

		const mixed = renderContent(
			'&lt;!-- CETagParser ~size=2\r\n&lt;font size=2&gt;外层<!-- CETagParser ~color=#0F0\r\n<font color="#0F0">内层</font></font>',
		);
		expect(mixed).toContain("外层");
		expect(mixed).toContain('<font color="#0F0">内层</font>');
		expect(mixed).not.toContain("CETagParser");

		const unbalanced = "&lt;!-- CETagParser ~size=5\r\n&lt;font size=5&gt;只有开标签没有闭标签";
		expect(() => renderContent(unbalanced)).not.toThrow();
		expect(renderContent(unbalanced)).toContain("只有开标签没有闭标签");
		expect(renderContent(unbalanced)).not.toContain("CETagParser");

		const collapsed = renderContent(
			"前&lt;!-- CETagParser ~size=2\r\n&lt;font size=2&gt;中&lt;!-- CETagParser ~/size\r\n&lt;/font&gt;后",
		);
		expect(collapsed).not.toMatch(/\n{4,}/);
		for (const s of ["前", "中", "后"]) expect(collapsed).toContain(s);

		const d1Sample = renderContent(
			"&lt;!-- CETagParser ~size=2\r\n&lt;font size=2&gt;：&lt;!-- CETagParser ~color=#CD5C5C\r\n&lt;font color=&quot;#CD5C5C&quot;&gt;在公共场所遛狗的&lt;!-- CETagParser ~/color\r\n&lt;/font&gt;请拴绳&lt;!-- CETagParser ~/size\r\n&lt;/font&gt;",
		);
		expect(d1Sample).toMatch(/<font[^>]*size="?2"?/);
		expect(d1Sample).toMatch(/<font[^>]*color="?#CD5C5C"?/i);
		expect(d1Sample).toContain("在公共场所遛狗的");
		expect(d1Sample).toContain("请拴绳");
		expect(d1Sample).not.toContain("CETagParser");
	});

	it("enforces gate isolation, blocks XSS/javascript: URLs, and replaces smileys inside decoded content", () => {
		const literal = renderContent("纯文字介绍 &lt;font size=5&gt; 这是字面量");
		expect(literal).not.toMatch(/<font[^>]*size="?5"?[^>]*>/);
		expect(literal).toContain("纯文字介绍");

		const xss = renderContent(
			"&lt;!-- CETagParser ~size=2\r\n&lt;font size=2&gt;&lt;script&gt;alert(1)&lt;/script&gt;OK&lt;!-- CETagParser ~/size\r\n&lt;/font&gt;",
		);
		expect(xss).not.toContain("<script");
		expect(xss).not.toContain("alert(1)");
		expect(xss).toContain("OK");

		const jsUrl = renderContent(
			"&lt;!-- CETagParser ~url=javascript:alert(1)\r\n&lt;a href=&quot;javascript:alert(1)&quot;&gt;evil&lt;!-- CETagParser ~/url\r\n&lt;/a&gt;",
		);
		expect(jsUrl).not.toMatch(/href\s*=\s*"?javascript:/i);

		const smiley = renderContent(
			"&lt;!-- CETagParser ~size=3\r\n&lt;font size=3&gt;hi :smile: there&lt;!-- CETagParser ~/size\r\n&lt;/font&gt;",
		);
		expect(smiley).toContain('class="smiley"');
		expect(smiley).not.toMatch(/(^|[^"]):smile:(?!")/);
		expect(smiley).toContain("hi");
		expect(smiley).toContain("there");
	});
});

describe("historical grapeman images", () => {
	it.each(["http://jobs.tongji.net", "https://bbs.tongji.net", "https://t.no.mt"])(
		"renders %s images through the CDN as inline smileys",
		(origin) => {
			for (let index = 1; index <= 24; index++) {
				const file = `${String(index).padStart(2, "0")}.gif`;
				const result = renderContent(
					`<img src="${origin}/static/image/smiley/grapeman/${file}" class="legacy" alt="grapeman">`,
				);
				expect(result).toContain(`src="https://t.no.mt/static/image/smiley/grapeman/${file}"`);
				expect(result).toContain('class="smiley"');
				expect(result).not.toContain("legacy");
				expect(result).toContain('alt="grapeman"');
			}
		},
	);

	it("handles images without classes, remains idempotent, and tolerates missing src", () => {
		const result = renderContent(
			'<img src="http://jobs.tongji.net/static/image/smiley/grapeman/06.gif">',
		);
		expect(result).toContain('class="smiley"');
		expect(renderContent(result)).toBe(result);
		expect(renderContent('<img alt="missing">')).not.toContain('class="smiley"');
	});

	it.each([
		"https://t.no.mt/static/image/smiley/grapeman/00.gif",
		"https://t.no.mt/static/image/smiley/grapeman/25.gif",
		"https://t.no.mt.evil.test/static/image/smiley/grapeman/06.gif",
		"https://example.com/static/image/smiley/grapeman/06.gif",
	])("does not reinterpret unrecognized image URLs: %s", (src) => {
		expect(renderContent(`<img src="${src}">`)).not.toContain('class="smiley"');
	});
});

describe("legacy internal link rewriting", () => {
	it.each([
		[
			'<a href="http://bbs.tongji.net/viewthread.php?tid=671274&amp;page=17&amp;fromuid=75110#pid8729611" target="_blank">第26章</a>',
			'<a href="/posts/8729611?tid=671274">第26章</a>',
		],
		[
			'<a href="forum.php?mod=redirect&amp;goto=findpost&amp;pid=9121951&amp;ptid=809947">回溯</a>',
			'<a href="/posts/9121951?tid=809947">回溯</a>',
		],
		[
			'<a href="http://bbs.tongji.net/redirect.php?goto=findpost&amp;pid=7095419&amp;ptid=482718">回溯</a>',
			'<a href="/posts/7095419?tid=482718">回溯</a>',
		],
		[
			'<a href="http://bbs.tongji.net/thread-63879-1-1.html">原帖</a>',
			'<a href="/threads/63879">原帖</a>',
		],
		[
			'<a href="http://bbs.tongji.net/forumdisplay.php?fid=228&amp;page=2">版块</a>',
			'<a href="/forums/228/2">版块</a>',
		],
		[
			'<a href="http://bbs.tongji.net/space-uid-157812.html">空间</a>',
			'<a href="/users/157812">空间</a>',
		],
	])("rewrites legacy internal link %#", (html, expected) => {
		expect(renderContent(html)).toBe(expected);
	});

	it("keeps external Discuz links with _blank and remains idempotent on rewritten internal links", () => {
		const external = renderContent(
			'<a href="http://bbs.db.kingsoft.com/viewthread.php?tid=557197">外站</a>',
		);
		expect(external).toContain('href="http://bbs.db.kingsoft.com/viewthread.php?tid=557197"');
		expect(external).toContain('target="_blank"');
		expect(external).toContain('rel="nofollow noopener noreferrer"');

		const first = renderContent(
			'<a href="http://bbs.tongji.net/viewthread.php?tid=671274&amp;page=17#pid8729611">章</a>',
		);
		expect(first).toBe('<a href="/posts/8729611?tid=671274">章</a>');
		expect(renderContent(first)).toBe(first);
	});
});

describe("class, id, and aria-* restrictions", () => {
	it("strips arbitrary class, id, and aria-* attributes while preserving whitelisted classes", () => {
		const input = [
			'<div class="quote fixed inset-0 z-50 bg-basalt-card" id="main-content" aria-hidden="true">',
			'<span class="quote-header fixed">引用</span>',
			'<p class="sr-only" id="fake-p" aria-label="fake">正文</p>',
			'<div class="dz-edit-notice evil">编辑提示</div>',
			'<div class="dz-hidden-content evil">隐藏内容</div>',
			'<img src="https://t.no.mt/static/image/smiley/default/smile.gif" class="smiley fixed" id="sm1" aria-label="img" />',
			"</div>",
		].join("");
		const result = renderContent(input);

		expect(result).toContain('<div class="quote">');
		expect(result).toContain('<span class="quote-header">引用</span>');
		expect(result).toContain("<p>正文</p>");
		expect(result).toContain('<div class="dz-edit-notice">编辑提示</div>');
		expect(result).toContain('<div class="dz-hidden-content">隐藏内容</div>');
		expect(result).toContain('class="smiley"');
		expect(result).not.toMatch(/\b(?:id|aria-hidden|aria-label)=/);
		expect(result).not.toMatch(/inset-0|z-50|bg-basalt-card|sr-only|\bevil\b|\bfixed\b/);
	});
});

describe("sanitizeInlineHtml", () => {
	it("handles nullish, safe inline tags, and XSS payloads", () => {
		expect(sanitizeInlineHtml(null)).toBe("");
		expect(sanitizeInlineHtml(undefined)).toBe("");
		expect(sanitizeInlineHtml('<strong>ok</strong> <font color="#123456">c</font>')).toBe(
			'<strong>ok</strong> <font color="#123456">c</font>',
		);
		expect(sanitizeInlineHtml("<<script>script>alert(1)<</script>/script>")).not.toContain(
			"<script",
		);
		expect(sanitizeInlineHtml("<<div>img src=x onerror=alert(1)>")).not.toContain("<img");
		expect(sanitizeInlineHtml('<a href="java\tscript:alert(1)">x</a>')).not.toContain("href=");
	});
});
