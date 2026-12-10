export function parseIntParam(raw: string | undefined | null): number | null {
	if (raw == null || raw === "") return null;
	const n = Number.parseInt(raw, 10);
	return Number.isNaN(n) ? null : n;
}

export function parsePageParam(raw: string | undefined | null): number {
	const n = parseIntParam(raw);
	return n != null && n >= 1 ? n : 1;
}
