import { decodeHTML } from "entities";
import sanitize from "sanitize-html";
import { isCanonicalInternalHref, rewriteLegacyInternalHref } from "./legacy-url";
import { replaceSmileyCodesWithImages } from "./smiley";

const RE_EDIT_NOTICE =
	/\[i=s\]\s*本帖最后由\s+(.+?)\s+于\s+(\d{4}-\d{1,2}-\d{1,2}\s+\d{1,2}:\d{2})\s+编辑\s*(?:<\/em>|\[\/i\])?/g;
const RE_FLY = /\[fly\]([\s\S]*?)\[\/fly\]/gi;
const RE_ALIGN = /\[align=(center|left|right)\]([\s\S]*?)\[\/align\]/gi;
const RE_HIDE = /\[hide\]([\s\S]*?)\[\/hide\]/gi;
const RE_FLOAT = /\[float=(left|right)\]([\s\S]*?)\[\/float\]/gi;

const BBCODE_PRE_ALIGN: readonly [RegExp, string][] = [
	[RE_FLY, "$1"],
	[/\[move\]([\s\S]*?)\[\/move\]/gi, "$1"],
	[/\[glow=([^\]]*)\]([\s\S]*?)\[\/glow\]/gi, "$2"],
	[/\[shadow=([^\]]*)\]([\s\S]*?)\[\/shadow\]/gi, "$2"],
];

const BBCODE_POST_ALIGN: readonly [RegExp, string][] = [
	[/\[font=[^\]]*\]([\s\S]*?)\[\/font\]/gi, "$1"],
	[/\[\/?color(?:=[^\]]*)?\]/gi, ""],
	[/\[backcolor=[^\]]*\]([\s\S]*?)\[\/backcolor\]/gi, "$1"],
	[/\[free\]([\s\S]*?)\[\/free\]/gi, "$1"],
	[RE_HIDE, '<div class="dz-hidden-content">[隐藏内容]</div>'],
	[
		/\[hide=\d+\]([\s\S]*?)\[\/hide\]/gi,
		'<div class="dz-hidden-content">[需要积分查看的隐藏内容]</div>',
	],
	[/\[p=([^\]]*)\]([\s\S]*?)\[\/p\]/gi, "$2"],
];

const BBCODE_ORPHANS: readonly [RegExp, string][] = [
	[/\[i=s\]\s*/gi, ""],
	[/编辑\s*<\/em>/gi, "编辑"],
];

function applyReplacements(input: string, rules: readonly [RegExp, string][]): string {
	let result = input;
	for (const [pattern, replacement] of rules) result = result.replace(pattern, replacement);
	return result;
}

function transformEditNotices(html: string): string {
	return html.replace(
		RE_EDIT_NOTICE,
		(_match, username, datetime) =>
			`<div class="dz-edit-notice">本帖最后由 ${escapeHtml(username)} 于 ${escapeHtml(datetime)} 编辑</div>`,
	);
}

function cleanupLegacyBBCode(html: string): string {
	let result = applyReplacements(html, BBCODE_PRE_ALIGN);
	result = result.replace(RE_ALIGN, (_match, align: string, content: string) => {
		const safeAlign = align.toLowerCase();
		return safeAlign === "center" || safeAlign === "left" || safeAlign === "right"
			? `<div style="text-align:${safeAlign}">${content}</div>`
			: content;
	});
	result = applyReplacements(result, BBCODE_POST_ALIGN);
	result = result.replace(RE_FLOAT, (_match, direction: string, content: string) => {
		const safeDir = direction.toLowerCase();
		return safeDir === "left" || safeDir === "right"
			? `<div style="float:${safeDir}">${content}</div>`
			: content;
	});
	return applyReplacements(result, BBCODE_ORPHANS);
}

const CETAGPARSER_PATTERNS: readonly RegExp[] = [
	/&lt;!--\s*CETagParser\s+~color=[^-]*\r?\n?&lt;font\s+color=&quot;[^&]*&quot;&gt;/gi,
	/&lt;!--\s*CETagParser\s+~\/color\r?\n?&lt;\/font&gt;/gi,
	/&lt;!--\s*CETagParser\s+~\/?quote[^&]*&gt;/gi,
	/&lt;!--\s*CETagParser\s+~\/?url[^&]*&gt;/gi,
	/&lt;!--\s*CETagParser\s+[^&]*&gt;/gi,
];

function cleanupCETagParser(html: string): string {
	let result = html;
	for (const pattern of CETAGPARSER_PATTERNS) result = result.replace(pattern, "");
	return result;
}

// Match both closed `<!-- CETagParser ... -->` and Discuz's newline-terminated form.
const RE_CETAGPARSER_DECODED = /<!--\s*CETagParser\s+(?:[^>]*?-->|[^\r\n]*?(?=\r?\n|$))\r?\n?/gi;

const LEGACY_URL_REWRITES: readonly [string, string][] = [
	["http://bbs.tongji.net/images/smiles/", "https://t.no.mt/static/image/smiley/default/"],
	["https://bbs.tongji.net/images/smiles/", "https://t.no.mt/static/image/smiley/default/"],
	["http://bbs.tongji.net/images/common/", "https://t.no.mt/static/image/common/"],
	["https://bbs.tongji.net/images/common/", "https://t.no.mt/static/image/common/"],
];

function rewriteLegacyUrls(html: string): string {
	let result = html;
	for (const [oldUrl, nextUrl] of LEGACY_URL_REWRITES) {
		result = result.split(oldUrl).join(nextUrl);
	}
	return result;
}

const ALLOWED_TAGS =
	"p br hr span div strong b em i u s strike del ins sub sup small mark h1 h2 h3 h4 h5 h6 ul ol li a img table thead tbody tr th td blockquote pre code figure figcaption font center".split(
		" ",
	);
const ALLOWED_ATTRIBUTES: Record<string, string[]> = {
	"*": ["title", "lang", "dir", "style"],
	a: ["href", "target", "rel"],
	img: ["src", "alt", "width", "height", "loading", "align", "border"],
	font: ["color", "size", "face"],
	div: ["align"],
	p: ["align"],
	h1: ["align"],
	h2: ["align"],
	h3: ["align"],
	h4: ["align"],
	h5: ["align"],
	h6: ["align"],
	hr: ["width", "align"],
	table: ["width", "align", "border", "cellpadding", "cellspacing", "bgcolor"],
	thead: ["align", "valign", "bgcolor"],
	tbody: ["align", "valign", "bgcolor"],
	tr: ["align", "valign", "bgcolor"],
	th: ["width", "height", "colspan", "rowspan", "scope", "align", "valign", "bgcolor"],
	td: ["width", "height", "colspan", "rowspan", "scope", "align", "valign", "bgcolor"],
};
const ALLOWED_CLASSES: Record<string, string[]> = {
	div: ["quote", "quote-header", "dz-edit-notice", "dz-hidden-content"],
	span: ["quote-header"],
	img: ["smiley"],
};
const NON_TEXT_TAGS =
	"script style textarea option xmp iframe object svg math template noscript".split(" ");
const INLINE_ALLOWED_TAGS = ["strong", "b", "em", "i", "u", "s", "font", "span", "a", "br"];
const INLINE_ALLOWED_ATTRIBUTES: Record<string, string[]> = {
	font: ["color"],
	span: ["style"],
	a: ["href", "title", "target", "rel"],
};
const SAFE_COLOR_RE =
	/^(?:#[0-9a-f]{3}|#[0-9a-f]{6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|[a-z]{3,20})$/i;

function sanitizeHtml(html: string): string {
	return sanitize(html, {
		allowedTags: ALLOWED_TAGS,
		allowedAttributes: ALLOWED_ATTRIBUTES,
		allowedClasses: ALLOWED_CLASSES,
		allowedSchemes: ["http", "https", "ftp", "mailto"],
		allowedSchemesByTag: { img: ["http", "https"] },
		allowedStyles: {
			"*": {
				"text-align": [/^(left|center|right)$/],
				float: [/^(left|right)$/],
			},
		},
		transformTags: {
			a: (tagName, attribs) => {
				const rewritten = rewriteLegacyInternalHref(attribs.href);
				if (rewritten) {
					const { target: _target, rel: _rel, ...rest } = attribs;
					return { tagName, attribs: { ...rest, href: rewritten } };
				}
				if (isCanonicalInternalHref(attribs.href)) {
					const { target: _target, rel: _rel, ...rest } = attribs;
					return { tagName, attribs: rest };
				}
				return {
					tagName,
					attribs: { ...attribs, target: "_blank", rel: "nofollow noopener noreferrer" },
				};
			},
			img: (tagName, attribs) => {
				const grapeman = attribs.src?.match(
					/^https?:\/\/(?:t\.no\.mt|bbs\.tongji\.net|jobs\.tongji\.net)\/static\/image\/smiley\/grapeman\/(0[1-9]|1\d|2[0-4])\.gif$/,
				);
				if (!grapeman) return { tagName, attribs };
				return {
					tagName,
					attribs: {
						...attribs,
						src: `https://t.no.mt/static/image/smiley/grapeman/${grapeman[1]}.gif`,
						class: "smiley",
					},
				};
			},
		},
		nonTextTags: NON_TEXT_TAGS,
	});
}

export function sanitizeInlineHtml(html: string | undefined | null): string {
	if (!html) return "";

	return sanitize(html, {
		allowedTags: INLINE_ALLOWED_TAGS,
		allowedAttributes: INLINE_ALLOWED_ATTRIBUTES,
		allowedSchemes: ["http", "https", "mailto"],
		allowProtocolRelative: false,
		allowedStyles: {
			span: {
				color: [SAFE_COLOR_RE],
			},
		},
		nonTextTags: NON_TEXT_TAGS,
		transformTags: {
			font: (tagName, attribs) => {
				const nextAttribs = { ...attribs };
				if (nextAttribs.color !== undefined) {
					const trimmed = nextAttribs.color.trim();
					if (SAFE_COLOR_RE.test(trimmed)) {
						nextAttribs.color = trimmed;
					} else {
						delete nextAttribs.color;
					}
				}
				return { tagName, attribs: nextAttribs };
			},
			a: (tagName, attribs) => {
				const nextAttribs = { ...attribs };
				const target =
					nextAttribs.target === "_blank" || nextAttribs.target === "_self"
						? nextAttribs.target
						: "_blank";
				nextAttribs.target = target;

				if (!nextAttribs.rel) {
					nextAttribs.rel = "nofollow noopener noreferrer";
				} else if (target === "_blank") {
					const tokens = nextAttribs.rel.trim().split(/\s+/).filter(Boolean);
					if (!tokens.includes("noopener")) {
						tokens.push("noopener");
					}
					nextAttribs.rel = tokens.join(" ");
				}

				return { tagName, attribs: nextAttribs };
			},
		},
	});
}

function escapeHtml(str: string): string {
	return str
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#x27;");
}

export function renderContent(content: string): string {
	if (!content) return content;

	let result = content;
	if (result.includes("CETagParser")) {
		result = decodeHTML(decodeHTML(result)).replace(RE_CETAGPARSER_DECODED, "");
	}
	result = rewriteLegacyUrls(result);
	result = transformEditNotices(result);
	result = cleanupLegacyBBCode(result);
	result = cleanupCETagParser(result);
	result = replaceSmileyCodesWithImages(result);
	return sanitizeHtml(result);
}

const TEXT_BREAK_TAGS = new Set(
	"p br hr div blockquote pre h1 h2 h3 h4 h5 h6 ul ol li table tr td th figure figcaption center".split(
		" ",
	),
);
const RE_BBCODE_TAG =
	/\[\/?(?:b|i|u|s|strike|color|size|font|url|email|img|quote|code|list|\*|table|tr|td)(?:=[^\]]*)?\]/gi;

export function contentToText(content: string | null | undefined): string {
	if (!content) return "";
	let text = "";
	sanitize(renderContent(content), {
		allowedTags: [],
		allowedAttributes: {},
		onOpenTag(tag, attributes) {
			if (TEXT_BREAK_TAGS.has(tag)) text += " ";
			if (tag === "img") text += ` ${attributes.alt || "[图片]"} `;
		},
		onCloseTag(tag) {
			if (TEXT_BREAK_TAGS.has(tag)) text += " ";
		},
		textFilter(value) {
			text += decodeHTML(value);
			return "";
		},
	});
	return text.replace(RE_BBCODE_TAG, "").replace(/\s+/g, " ").trim();
}

export {
	cleanupCETagParser,
	cleanupLegacyBBCode,
	escapeHtml,
	RE_ALIGN,
	RE_EDIT_NOTICE,
	RE_FLY,
	RE_HIDE,
	rewriteLegacyUrls,
	sanitizeHtml,
	transformEditNotices,
};
