import type { Env } from "./env";

export interface CensorMatch {
	word: { id: number; find: string; replacement: string; action: string };
	found: string;
}

export interface CensorResult {
	matched: boolean;
	action: "ban" | "replace" | null;
	matches: CensorMatch[];
	filtered: string | null;
}

export async function checkCensorWords(content: string, env: Env): Promise<CensorResult> {
	const rows = await env.DB.prepare("SELECT id, find, replacement, action FROM censor_words").all();

	if (!rows.results || rows.results.length === 0) {
		return { matched: false, action: null, matches: [], filtered: null };
	}

	const matches: CensorMatch[] = [];
	let hasBan = false;
	let filtered = content;

	for (const row of rows.results) {
		const r = row as { id: number; find: string; replacement: string; action: string };
		const findStr = r.find;

		let regex: RegExp;
		if (findStr.startsWith("/") && findStr.lastIndexOf("/") > 0) {
			const pattern = findStr.slice(1, findStr.lastIndexOf("/"));
			try {
				regex = new RegExp(pattern, "gi");
			} catch {
				continue;
			}
		} else {
			regex = new RegExp(escapeRegExp(findStr), "gi");
		}

		const match = content.match(regex);
		if (match) {
			matches.push({
				word: { id: r.id, find: r.find, replacement: r.replacement, action: r.action },
				found: match[0],
			});

			if (r.action === "ban") {
				hasBan = true;
			} else if (r.action === "replace") {
				filtered = filtered.replace(regex, r.replacement);
			}
		}
	}

	if (matches.length === 0) {
		return { matched: false, action: null, matches: [], filtered: null };
	}

	if (hasBan) {
		return { matched: true, action: "ban", matches, filtered: null };
	}

	return { matched: true, action: "replace", matches, filtered };
}

export async function applyCensorFilter(
	content: string,
	env: Env,
): Promise<{ content: string; banned: boolean }> {
	const result = await checkCensorWords(content, env);

	if (!result.matched) {
		return { content, banned: false };
	}

	if (result.action === "ban") {
		return { content, banned: true };
	}

	return { content: result.filtered ?? content, banned: false };
}

function escapeRegExp(str: string): string {
	return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
