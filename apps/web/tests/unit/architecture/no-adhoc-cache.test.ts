import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
	findIdentifierLines,
	findLines,
	stripCommentsAndStrings,
	type Violation,
	walkSourceFiles,
} from "./scan-helpers";

const REACT_CACHE_FILE = "lib/forum-cache.ts";
const TTL_ALLOWED_FILES = new Set(["lib/ttl-cache.ts", "lib/memory-runtime.ts"]);

const REACT_CACHE_IMPORT_RE = /import\s*\{[^}]*\bcache\b[^}]*\}\s*from\s*["']react["']/;
const BARE_CACHE_CALL_RE = /(^|[^A-Za-z0-9_$.])cache\s*\(/;
const TTL_BARE_RE = /\bttl\b/;

const TTL_IDENTIFIERS = [
	"cacheExpiry",
	"CACHE_TTL",
	"cachedData",
	"cachedAt",
	"expiresAt",
	"ttlMs",
	"inFlight",
	"inflight",
	"requireLoginCache",
] as const;

function checkReactCacheBoundary(rel: string, src: string, stripped: string): Violation[] {
	if (rel === REACT_CACHE_FILE) return [];
	const out: Violation[] = [];
	const strippedLines = stripped.split("\n");
	const importLines = findLines(
		src,
		(line, i) => /\bimport\b/.test(strippedLines[i] ?? "") && REACT_CACHE_IMPORT_RE.test(line),
	);
	if (importLines.length > 0) {
		out.push({
			file: rel,
			rule: "React `import { cache } from 'react'` is only allowed in lib/forum-cache.ts",
			lines: importLines,
		});
	}
	const callLines = findLines(stripped, (line) => BARE_CACHE_CALL_RE.test(line));
	if (callLines.length > 0) {
		out.push({
			file: rel,
			rule: "Bare `cache(` call is only allowed in lib/forum-cache.ts (use createTtlCache for TTL caches)",
			lines: callLines,
		});
	}
	return out;
}

function checkTtlBoundary(rel: string, stripped: string): Violation[] {
	if (TTL_ALLOWED_FILES.has(rel)) return [];
	const out: Violation[] = [];
	for (const ident of TTL_IDENTIFIERS) {
		const lines = findIdentifierLines(stripped, ident);
		if (lines.length > 0) {
			out.push({
				file: rel,
				rule: `Ad-hoc TTL identifier \`${ident}\` is only allowed in lib/ttl-cache.ts`,
				lines,
			});
		}
	}
	const ttlLines = findLines(stripped, (line) => TTL_BARE_RE.test(line));
	if (ttlLines.length > 0) {
		out.push({
			file: rel,
			rule: "Bare `ttl` identifier is only allowed in lib/ttl-cache.ts",
			lines: ttlLines,
		});
	}
	return out;
}

describe("architecture: Phase B — cache-layer boundaries in apps/web/src", () => {
	it("React `cache()` and ad-hoc TTL state are confined to their boundary files", async () => {
		const violations: Violation[] = [];
		for await (const { abs, rel } of walkSourceFiles()) {
			const src = await readFile(abs, "utf8");
			const stripped = stripCommentsAndStrings(src);
			violations.push(...checkReactCacheBoundary(rel, src, stripped));
			violations.push(...checkTtlBoundary(rel, stripped));
		}

		if (violations.length > 0) {
			expect.fail(
				[
					"Phase B cache-layer guard: ad-hoc cache state is forbidden.",
					"  - React render-pass dedupe must go through `lib/forum-cache.ts`.",
					"  - In-memory TTL caches must be built with `createTtlCache` from `lib/ttl-cache.ts`.",
					"",
					"Violations:",
					...violations.map((v) => `  - apps/web/src/${v.file}:${v.lines.join(",")}  [${v.rule}]`),
				].join("\n"),
			);
		}
	});
});
