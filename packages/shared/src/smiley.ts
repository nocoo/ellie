// Smiley code -> CDN image replacement (display-time only, no data mutation).

// Closed whitelist in picker order. `200.gif` is intentionally excluded (bare `:200:` collides with IPv6).
const DEFAULT_SMILEY_NAMES: readonly string[] = (
	"laugh ico29 tounge w00t eh unhappy wink dozingoff smile_cool bigsmile rolleyes angry omg crazy cool " +
	"beer_smile thumbs_down_smile thumbs_up_smile food_smile music_smile stupid_smile kiss_smile " +
	"fight_smile devil_smile titter smile angel_smile embaressed_smile biggrin dizzy mad sweat curse " +
	"confused_smile cry wink_smile whatchutalkingabout_smile heart_smile broken_heart_smile rose_smile " +
	"wilted_rose_smile victory handshake tongue sad shades_smile shocked shutup loveliness lol sleepy " +
	"huffy shy funk smile_cry 6 7 8 9 10 11 12 15 16 bowwow_smile cake_smile hug lightbulb_smile " +
	"sleepy_smile smile_8ball smile_angry smile_approve smile_big smile_blackeye smile_blush " +
	"smile_clown smile_dead smile_disapprove smile_evil smile_kisses smile_question smile_sad " +
	"smile_shy smile_sleepy smile_tongue smile_wink star_smile time 2 1 3 5 4 14 13 " +
	"musical_note_smile phone_smile moon_smile kiss call camera_smile clock_smile coffee_smile " +
	"dude_hug_smile envelope_smile film_smile kittykay_smile"
).split(" ");

const DEFAULT_NAMED_SMILEY_NAMES = DEFAULT_SMILEY_NAMES.filter((name) => /^[a-z]/.test(name));
const DEFAULT_NAMED_SMILEY_SET: ReadonlySet<string> = new Set(DEFAULT_NAMED_SMILEY_NAMES);

const COOLMONKEY_ID_START = 133;
const COOLMONKEY_ID_END = 148;
const COMCOM_ID_START = 149;
const COMCOM_ID_END = 172;
const NUMBERED_SMILEY_MIN = 1;
const NUMBERED_SMILEY_MAX = 16;

function namedSmileyFilename(name: string): string | null {
	return DEFAULT_NAMED_SMILEY_SET.has(name) ? `${name}.gif` : null;
}

function coolmonkeyFilename(id: number): string | null {
	if (!Number.isInteger(id) || id < COOLMONKEY_ID_START || id > COOLMONKEY_ID_END) return null;
	return `${(id - COOLMONKEY_ID_START + 1).toString().padStart(2, "0")}.gif`;
}

function comcomFilename(id: number): string | null {
	if (!Number.isInteger(id) || id < COMCOM_ID_START || id > COMCOM_ID_END) return null;
	return `${id - COMCOM_ID_START + 1}.gif`;
}

function numberedFilename(num: number): string | null {
	if (!Number.isInteger(num) || num < NUMBERED_SMILEY_MIN || num > NUMBERED_SMILEY_MAX) {
		return null;
	}
	return `${num}.gif`;
}

function escapeAttr(s: string): string {
	return s
		.replace(/&/g, "&amp;")
		.replace(/"/g, "&quot;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

function smileyImg(dir: string, file: string, code: string): string {
	return `<img src="${getSmileyImageUrl(dir, file)}" alt="${escapeAttr(code)}" class="smiley" />`;
}

// Specific patterns run before general patterns so {:2_133:} is consumed before :2_133:.
const TOKEN_RULES: readonly [RegExp, string, (capture: string) => string | null][] = [
	[/\{:2_(\d{1,4}):\}/g, "coolmonkey", (id) => coolmonkeyFilename(Number(id))],
	[/\{:3_(\d{1,4}):\}/g, "comcom", (id) => comcomFilename(Number(id))],
	[/(?<!\{):(\d{1,2}):(?!\})/g, "default", (num) => numberedFilename(Number(num))],
	[/(?<!\{):([a-z][a-z0-9_]{0,29})(?:\.gif)?:(?!\})/g, "default", namedSmileyFilename],
];

function applyTokenReplacements(text: string): string {
	let result = text;
	for (const [pattern, dir, resolveFile] of TOKEN_RULES) {
		result = result.replace(pattern, (match, capture: string) => {
			const file = resolveFile(capture);
			return file ? smileyImg(dir, file, match) : match;
		});
	}
	return result;
}

const RAW_TEXT_TAGS = new Set(["script", "style", "code", "pre", "textarea", "title"]);
const RE_TAG_NAME = /^<\/?([a-zA-Z][a-zA-Z0-9]*)/;

function findMarkupEnd(html: string, i: number): number {
	if (html.startsWith("<!--", i)) {
		const close = html.indexOf("-->", i + 4);
		return close === -1 ? html.length : close + 3;
	}
	const close = html.indexOf(">", i + 1);
	return close === -1 ? html.length : close + 1;
}

function nextRawState(rawTextTag: string | null, tagText: string): string | null {
	const m = RE_TAG_NAME.exec(tagText);
	if (!m) return rawTextTag;
	const tagName = m[1].toLowerCase();
	const isClose = tagText.startsWith("</");

	if (rawTextTag) return isClose && tagName === rawTextTag ? null : rawTextTag;
	if (isClose || tagText.endsWith("/>")) return null;
	return RAW_TEXT_TAGS.has(tagName) ? tagName : null;
}

function walkHtmlAndReplace(html: string): string {
	const len = html.length;
	let out = "";
	let i = 0;
	let textStart = 0;
	let rawTextTag: string | null = null;

	const flushTextUpTo = (end: number): void => {
		if (end <= textStart) return;
		const segment = html.slice(textStart, end);
		out += rawTextTag ? segment : applyTokenReplacements(segment);
	};

	while (i < len) {
		if (html[i] !== "<") {
			i++;
			continue;
		}
		const isMarkup =
			html.startsWith("<!", i) || html.startsWith("<?", i) || RE_TAG_NAME.test(html.slice(i));
		if (!isMarkup) {
			i++;
			continue;
		}
		flushTextUpTo(i);
		const end = findMarkupEnd(html, i);
		const tagText = html.slice(i, end);
		out += tagText;
		rawTextTag = nextRawState(rawTextTag, tagText);
		i = end;
		textStart = i;
	}

	flushTextUpTo(len);
	return out;
}

export function replaceSmileyCodesWithImages(html: string): string {
	return html ? walkHtmlAndReplace(html) : html;
}

export {
	comcomFilename,
	coolmonkeyFilename,
	DEFAULT_NAMED_SMILEY_NAMES,
	DEFAULT_NAMED_SMILEY_SET,
	escapeAttr,
	namedSmileyFilename,
	numberedFilename,
};

export interface SmileyItem {
	code: string;
	file: string;
}

export const SMILEY_PACKS: Record<string, SmileyItem[]> = {
	default: DEFAULT_SMILEY_NAMES.map((name) => ({ code: `:${name}:`, file: `${name}.gif` })),
	coolmonkey: Array.from({ length: 16 }, (_, i) => ({
		code: `{:2_${COOLMONKEY_ID_START + i}:}`,
		file: `${String(i + 1).padStart(2, "0")}.gif`,
	})),
	comcom: Array.from({ length: 24 }, (_, i) => ({
		code: `{:3_${COMCOM_ID_START + i}:}`,
		file: `${i + 1}.gif`,
	})),
};

export function getSmileyImageUrl(pack: string, file: string): string {
	return `https://t.no.mt/static/image/smiley/${pack}/${file}`;
}
