const ALLOW_LIST: Record<string, Set<string>> = {
	strong: new Set(),
	b: new Set(),
	em: new Set(),
	i: new Set(),
	u: new Set(),
	s: new Set(),
	font: new Set(["color"]),
	span: new Set(["style"]),
	a: new Set(["href", "title", "target", "rel"]),
	br: new Set(),
};

const TAG_RE = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)?\/?>/g;

const ATTR_RE = /([a-zA-Z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

const SAFE_STYLE_RE = /^\s*color\s*:\s*[^;]+;?\s*$/i;

function escapeAttr(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/"/g, "&quot;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

/** Sanitize an attribute value to prevent javascript: URLs etc. */
function isSafeValue(attr: string, value: string): boolean {
	if (attr === "href") {
		const trimmed = value.trim().toLowerCase();
		if (/^(javascript|data|vbscript)\s*:/i.test(trimmed)) return false;
		return true;
	}
	if (attr === "style") {
		return SAFE_STYLE_RE.test(value);
	}
	if (attr === "color") {
		if (/[<>"'()]/g.test(value) && !/^rgb/i.test(value)) return false;
		return true;
	}
	return true;
}

export function sanitizeInlineHtml(html: string | undefined | null): string {
	if (!html) return "";

	return html.replace(TAG_RE, (match, tagName: string, attrString: string) => {
		const tag = tagName.toLowerCase();
		const allowedAttrs = ALLOW_LIST[tag];

		if (!allowedAttrs) return "";

		if (match.startsWith("</")) return `</${tag}>`;

		if (allowedAttrs.size === 0) {
			return `<${tag}>`;
		}

		const safeAttrs: string[] = [];
		const raw = attrString || "";
		ATTR_RE.lastIndex = 0;
		for (let attrMatch = ATTR_RE.exec(raw); attrMatch !== null; attrMatch = ATTR_RE.exec(raw)) {
			const attrName = attrMatch[1].toLowerCase();
			const attrValue = attrMatch[2] ?? attrMatch[3] ?? "";
			if (allowedAttrs.has(attrName) && isSafeValue(attrName, attrValue)) {
				safeAttrs.push(`${attrName}="${escapeAttr(attrValue)}"`);
			}
		}

		if (tag === "a") {
			if (!safeAttrs.some((a) => a.startsWith("rel="))) {
				safeAttrs.push('rel="nofollow noopener"');
			}
			if (!safeAttrs.some((a) => a.startsWith("target="))) {
				safeAttrs.push('target="_blank"');
			}
		}

		const attrStr = safeAttrs.length > 0 ? ` ${safeAttrs.join(" ")}` : "";
		return `<${tag}${attrStr}>`;
	});
}
