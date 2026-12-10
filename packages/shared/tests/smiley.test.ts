import { describe, expect, test } from "vitest";
import {
	comcomFilename,
	coolmonkeyFilename,
	DEFAULT_NAMED_SMILEY_NAMES,
	DEFAULT_NAMED_SMILEY_SET,
	escapeAttr,
	namedSmileyFilename,
	numberedFilename,
	replaceSmileyCodesWithImages,
	SMILEY_PACKS,
} from "../src/smiley";

const CDN = "https://t.no.mt/static/image/smiley";
const img = (path: string, alt: string) =>
	`<img src="${CDN}/${path}" alt="${alt}" class="smiley" />`;

describe("escapeAttr", () => {
	test.each([
		['a"b', "a&quot;b"],
		["<script>", "&lt;script&gt;"],
		["a&b", "a&amp;b"],
		['"<>&', "&quot;&lt;&gt;&amp;"],
		[":smile:", ":smile:"],
	])("escapes %s -> %s", (input, expected) => {
		expect(escapeAttr(input)).toBe(expected);
	});
});

describe("filename mappers", () => {
	test.each([
		[133, "01.gif"],
		[148, "16.gif"],
		[140, "08.gif"],
		[132, null],
		[149, null],
		[0, null],
		[133.5, null],
		[Number.NaN, null],
	])("coolmonkeyFilename(%s) -> %s", (id, expected) => {
		expect(coolmonkeyFilename(id)).toBe(expected);
	});

	test.each([
		[149, "1.gif"],
		[172, "24.gif"],
		[155, "7.gif"],
		[148, null],
		[173, null],
		[149.9, null],
		[Number.NaN, null],
	])("comcomFilename(%s) -> %s", (id, expected) => {
		expect(comcomFilename(id)).toBe(expected);
	});

	test.each([
		["eh", "eh.gif"],
		["smile", "smile.gif"],
		["w00t", "w00t.gif"],
		["smile_blush", "smile_blush.gif"],
		["ico29", "ico29.gif"],
		["angel_smile", "angel_smile.gif"],
		["smile_8ball", "smile_8ball.gif"],
		["whatchutalkingabout_smile", "whatchutalkingabout_smile.gif"],
		["foo_bar1", null],
		["someemoji", null],
		["icon1", null],
		["icon9", null],
		["present_smile", null],
		["SMILE", null],
		["foo-bar", null],
		["foo.bar", null],
		["../x", null],
		["foo/bar", null],
		["", null],
	])("namedSmileyFilename(%s) -> %s", (name, expected) => {
		expect(namedSmileyFilename(name)).toBe(expected);
	});

	test.each([
		[1, "1.gif"],
		[16, "16.gif"],
		[8, "8.gif"],
		[0, null],
		[17, null],
		[-1, null],
		[1.5, null],
		[Number.NaN, null],
	])("numberedFilename(%s) -> %s", (id, expected) => {
		expect(numberedFilename(id)).toBe(expected);
	});
});

describe("replaceSmileyCodesWithImages", () => {
	test.each([
		"",
		"Hello world",
		'<p>No smileys <a href="#">here</a></p>',
		":angry_smile.gif:",
		":foo.gif:",
		":foo_bar1:",
		":someemoji:",
		":icon1:",
		":SMILE:",
		":Eh:",
		":1abc:",
		":_foo:",
		":../x:",
		":foo-bar:",
		":foo.bar:",
		":foo/bar:",
		`:${"a".repeat(31)}:`,
		":A:",
		":17:",
		":0:",
		"fe80::200:e8ff",
		"{:2_132:}",
		"{:2_200:}",
		"{:3_148:}",
		"{:3_173:}",
		"{:1_200:}",
		"{:1_220:}",
		"{:soso_e100:}",
		"{:soso__12345678901234567890_4:}",
		"12:30:00",
		"https://example.com",
		'class="text:bold"',
		":123:",
		":99:",
		'<img alt=":eh:" src="/x/:foo:.png" />',
		"<script>var s = ':smile:';</script><style>.x{content:':eh:';}</style>",
	])("leaves non-smiley, rejected, or attribute/script text unchanged: %s", (input) => {
		expect(replaceSmileyCodesWithImages(input)).toBe(input);
	});

	test.each([
		["Hello :smile: world", `Hello ${img("default/smile.gif", ":smile:")} world`],
		[":cry:", img("default/cry.gif", ":cry:")],
		[":w00t:", img("default/w00t.gif", ":w00t:")],
		[":ico29:", img("default/ico29.gif", ":ico29:")],
		[":smile_blush:", img("default/smile_blush.gif", ":smile_blush:")],
		[":tounge:", img("default/tounge.gif", ":tounge:")],
		[":eh:", img("default/eh.gif", ":eh:")],
		[":angry.gif:", img("default/angry.gif", ":angry.gif:")],
		[
			":whatchutalkingabout_smile:",
			img("default/whatchutalkingabout_smile.gif", ":whatchutalkingabout_smile:"),
		],
		[
			":ico29: :w00t: :angry.gif: :crazy: :eh:",
			[
				img("default/ico29.gif", ":ico29:"),
				img("default/w00t.gif", ":w00t:"),
				img("default/angry.gif", ":angry.gif:"),
				img("default/crazy.gif", ":crazy:"),
				img("default/eh.gif", ":eh:"),
			].join(" "),
		],
		[
			"hi :eh: and :smile: too",
			`hi ${img("default/eh.gif", ":eh:")} and ${img("default/smile.gif", ":smile:")} too`,
		],
		[
			":smile::victory:",
			`${img("default/smile.gif", ":smile:")}${img("default/victory.gif", ":victory:")}`,
		],
		[":1:", img("default/1.gif", ":1:")],
		[":16:", img("default/16.gif", ":16:")],
		["hey {:2_133:}", `hey ${img("coolmonkey/01.gif", "{:2_133:}")}`],
		["{:2_148:}", img("coolmonkey/16.gif", "{:2_148:}")],
		["{:3_149:}", img("comcom/1.gif", "{:3_149:}")],
		["{:3_172:}", img("comcom/24.gif", "{:3_172:}")],
		[
			"<p>Hello {:2_135:} world :smile: and {:3_150:} end</p>",
			`<p>Hello ${img("coolmonkey/03.gif", "{:2_135:}")} world ${img("default/smile.gif", ":smile:")} and ${img("comcom/2.gif", "{:3_150:}")} end</p>`,
		],
		[
			":smile: {:soso_e100:} {:2_140:}",
			`${img("default/smile.gif", ":smile:")} {:soso_e100:} ${img("coolmonkey/08.gif", "{:2_140:}")}`,
		],
		[
			'<a href="/search?q=:foo:" title=":bar:">:eh:</a>',
			`<a href="/search?q=:foo:" title=":bar:">${img("default/eh.gif", ":eh:")}</a>`,
		],
		[
			'<a href="/p?q={:2_133:}&t={:3_149:}">hi :smile:</a>',
			`<a href="/p?q={:2_133:}&t={:3_149:}">hi ${img("default/smile.gif", ":smile:")}</a>`,
		],
		[
			"<p>regular :smile:</p><code>literal :smile: stays</code>",
			`<p>regular ${img("default/smile.gif", ":smile:")}</p><code>literal :smile: stays</code>`,
		],
		[
			"<pre>:eh: {:2_133:} :1:</pre><p>:eh:</p>",
			`<pre>:eh: {:2_133:} :1:</pre><p>${img("default/eh.gif", ":eh:")}</p>`,
		],
		["<!-- :eh: stays --> hi :eh:", `<!-- :eh: stays --> hi ${img("default/eh.gif", ":eh:")}`],
		[
			"<b>:smile:</b><i>:cry:</i>plain :eh:",
			`<b>${img("default/smile.gif", ":smile:")}</b><i>${img("default/cry.gif", ":cry:")}</i>plain ${img("default/eh.gif", ":eh:")}`,
		],
		[
			"before :eh:<br/>after :smile:",
			`before ${img("default/eh.gif", ":eh:")}<br/>after ${img("default/smile.gif", ":smile:")}`,
		],
		[
			"<p>before <code>:eh:</code> after :eh:</p>",
			`<p>before <code>:eh:</code> after ${img("default/eh.gif", ":eh:")}</p>`,
		],
	])("replaces valid smiley tokens outside HTML attrs/code/comments %#", (input, expected) => {
		expect(replaceSmileyCodesWithImages(input)).toBe(expected);
	});

	test("keeps alt safe and produces consistent results on repeated calls", () => {
		const cool = replaceSmileyCodesWithImages("{:2_133:}");
		expect(cool).toContain('alt="{:2_133:}"');
		expect(cool).not.toContain("<script>");

		const sample = ":smile: {:2_133:} :w00t:";
		expect(replaceSmileyCodesWithImages(sample)).toBe(replaceSmileyCodesWithImages(sample));
	});
});

describe("SMILEY_PACKS picker data", () => {
	test("DEFAULT_NAMED_SMILEY_NAMES and SET stay deduplicated and filename-safe", () => {
		expect(DEFAULT_NAMED_SMILEY_SET.size).toBe(DEFAULT_NAMED_SMILEY_NAMES.length);
		expect(new Set(DEFAULT_NAMED_SMILEY_NAMES).size).toBe(DEFAULT_NAMED_SMILEY_NAMES.length);
		for (const name of DEFAULT_NAMED_SMILEY_NAMES) {
			expect(DEFAULT_NAMED_SMILEY_SET.has(name)).toBe(true);
			expect(name).toMatch(/^[a-z][a-z0-9_]{0,29}$/);
		}
	});

	test("pack entries align with whitelist and round-trip through the renderer", () => {
		const def = SMILEY_PACKS.default;
		expect(def.length).toBe(16 + DEFAULT_NAMED_SMILEY_NAMES.length);
		for (let i = 1; i <= 16; i++) {
			expect(def.find((s) => s.code === `:${i}:`)?.file).toBe(`${i}.gif`);
		}
		for (const name of DEFAULT_NAMED_SMILEY_NAMES) {
			expect(def.find((s) => s.code === `:${name}:`)?.file).toBe(`${name}.gif`);
		}
		for (const item of def) {
			const html = replaceSmileyCodesWithImages(item.code);
			expect(html).toContain(`/default/${item.file}`);
			expect(html).toContain(`alt="${item.code}"`);
		}

		expect(SMILEY_PACKS.coolmonkey.length).toBe(16);
		expect(SMILEY_PACKS.coolmonkey[0]).toEqual({ code: "{:2_133:}", file: "01.gif" });
		expect(SMILEY_PACKS.coolmonkey[15]).toEqual({ code: "{:2_148:}", file: "16.gif" });
		for (const item of SMILEY_PACKS.coolmonkey) {
			expect(replaceSmileyCodesWithImages(item.code)).toContain(`/coolmonkey/${item.file}`);
		}

		expect(SMILEY_PACKS.comcom.length).toBe(24);
		expect(SMILEY_PACKS.comcom[0]).toEqual({ code: "{:3_149:}", file: "1.gif" });
		expect(SMILEY_PACKS.comcom[23]).toEqual({ code: "{:3_172:}", file: "24.gif" });
		for (const item of SMILEY_PACKS.comcom) {
			expect(replaceSmileyCodesWithImages(item.code)).toContain(`/comcom/${item.file}`);
		}
	});

	test("excludes 0-hit / non-legacy names from the whitelist", () => {
		const excluded = [
			"icon1",
			"icon2",
			"icon3",
			"icon4",
			"icon5",
			"icon6",
			"icon7",
			"icon8",
			"icon9",
			"angry_smile",
			"omg_smile",
			"present_smile",
			"regular_smile",
			"sad_smile",
			"smile_shock",
			"teeth_smile",
			"tounge_smile",
		];
		for (const name of excluded) {
			expect(DEFAULT_NAMED_SMILEY_SET.has(name)).toBe(false);
		}
	});
});
