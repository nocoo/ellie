import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { findLines, stripCommentsAndStrings, walkSourceFiles } from "./scan-helpers";

const ALLOWLIST = new Set([
	"lib/api-client.ts",
	"lib/forum-api.ts",
	"lib/memory-runtime.ts",
	"lib/daily-statistics.ts",
	"auth.ts",
	"proxy.ts",
]);

const ALLOWED_PREFIXES = ["app/api/"] as const;
const FETCH_RE = /\bfetch\s*\(/;

function isAllowed(relPosix: string): boolean {
	if (ALLOWLIST.has(relPosix)) return true;
	return ALLOWED_PREFIXES.some(
		(prefix) => relPosix.startsWith(prefix) && relPosix.endsWith("/route.ts"),
	);
}

describe("architecture: Phase A — no raw fetch in apps/web/src", () => {
	it("only allowlisted files may call fetch() directly", async () => {
		const violations: { file: string; lines: number[] }[] = [];

		for await (const { abs, rel } of walkSourceFiles()) {
			if (isAllowed(rel)) continue;
			const src = await readFile(abs, "utf8");
			const hits = findLines(stripCommentsAndStrings(src), (line) => FETCH_RE.test(line));
			if (hits.length > 0) violations.push({ file: rel, lines: hits });
		}

		if (violations.length > 0) {
			expect.fail(
				[
					"Phase A network-layer guard: client raw fetch(...) is forbidden.",
					"All browser/component/hook/viewmodel network calls MUST go through `@/lib/forum-browser-api` or `@/lib/api-client`.",
					"",
					"Violations:",
					...violations.map((v) => `  - apps/web/src/${v.file}:${v.lines.join(",")}`),
				].join("\n"),
			);
		}
	});
});
