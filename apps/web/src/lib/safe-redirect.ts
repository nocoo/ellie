export function safeRedirect(raw: string | null | undefined, fallback = "/"): string {
	if (!raw || typeof raw !== "string") return fallback;
	if (raw.length === 0) return fallback;

	if (raw[0] !== "/") return fallback;
	if (raw.length >= 2 && (raw[1] === "/" || raw[1] === "\\")) return fallback;

	for (let i = 0; i < raw.length; i++) {
		const code = raw.charCodeAt(i);
		if (code < 0x20 || code === 0x7f) return fallback;
	}

	return raw;
}
