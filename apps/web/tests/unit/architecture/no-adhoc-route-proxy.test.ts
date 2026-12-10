import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	findIdentifierLines,
	findLines,
	SRC_ROOT,
	stripCommentsAndStrings,
	type Violation,
	walkSourceFiles,
} from "./scan-helpers";

const V1_ROUTES_DIR = join(SRC_ROOT, "app", "api", "v1");
const CATCH_ALL_ROUTE = "app/api/v1/[...path]/route.ts";
const PROXY_DISPATCHER = "lib/forum-proxy-routes.ts";

const ALLOWLIST: Record<string, string> = {
	"app/api/v1/settings/route.ts":
		"local public-settings memory reader with fail-open empty object fallback",
	"app/api/v1/upload/route.ts": "raw multipart upload passthrough",
	"app/api/v1/cap/[action]/route.ts":
		"Cap widget native JSON passthrough (not the Ellie {data,meta} envelope)",
};

const FORBIDDEN_MODULES = [
	"@/lib/forum-api",
	"@/lib/forum-auth",
	"@/lib/csrf",
	"@/lib/proxy-error",
] as const;

const FORBIDDEN_SYMBOLS = [
	"forumApi",
	"ForumApiError",
	"getWorkerJwt",
	"validateOrigin",
	"isMutatingMethod",
	"forumApiErrorToProxyResponse",
	"isEmailNotVerifiedPayload",
] as const;

function isRouteFile(rel: string): boolean {
	return rel.endsWith("/route.ts") || rel.endsWith("/route.tsx");
}

function importsFrom(line: string, mod: string): boolean {
	return new RegExp(`from\\s*["']${mod.replace(/[/-]/g, (c) => `\\${c}`)}["']`).test(line);
}

async function exists(abs: string): Promise<boolean> {
	try {
		return (await stat(abs)).isFile();
	} catch {
		return false;
	}
}

function checkForbidden(rel: string, src: string, stripped: string): Violation[] {
	const out: Violation[] = [];
	for (const mod of FORBIDDEN_MODULES) {
		const lines = findLines(src, (line) => importsFrom(line, mod));
		if (lines.length > 0) {
			out.push({
				file: rel,
				rule: `forbidden import from \`${mod}\` — use \`proxyRoute()\` from \`@/lib/forum-route-proxy\``,
				lines,
			});
		}
	}
	for (const sym of FORBIDDEN_SYMBOLS) {
		const lines = findIdentifierLines(stripped, sym);
		if (lines.length > 0) {
			out.push({
				file: rel,
				rule: `forbidden symbol \`${sym}\` — use \`proxyRoute()\` from \`@/lib/forum-route-proxy\``,
				lines,
			});
		}
	}
	return out;
}

function checkRequiredDelegation(
	rel: string,
	src: string,
	expectedModule: string,
	expectedSymbol: string,
): { file: string; reason: string } | null {
	const hasImport = src.split("\n").some((line) => importsFrom(line, expectedModule));
	if (!hasImport) return { file: rel, reason: `missing \`import ... from "${expectedModule}"\`` };
	if (!new RegExp(`\\b${expectedSymbol}\\b`).test(stripCommentsAndStrings(src))) {
		return {
			file: rel,
			reason: `imports ${expectedModule} but never references \`${expectedSymbol}\``,
		};
	}
	return null;
}

describe("architecture: Phase C — v1 route handlers must use proxyRoute()", () => {
	it("non-allowlisted v1 routes and proxy dispatcher do not import or reference forbidden helpers", async () => {
		const targets = [{ abs: join(SRC_ROOT, PROXY_DISPATCHER), rel: PROXY_DISPATCHER }];
		for await (const target of walkSourceFiles(V1_ROUTES_DIR, isRouteFile)) {
			if (!(target.rel in ALLOWLIST)) targets.push(target);
		}

		const violations: Violation[] = [];
		for (const { abs, rel } of targets) {
			const src = await readFile(abs, "utf8");
			violations.push(...checkForbidden(rel, src, stripCommentsAndStrings(src)));
		}

		if (violations.length > 0) {
			expect.fail(
				[
					"Phase C route-proxy guard: v1 route handlers must declare via `proxyRoute()` from `@/lib/forum-route-proxy.ts`.",
					"Add genuine exceptions to ALLOWLIST in `tests/unit/architecture/no-adhoc-route-proxy.test.ts`.",
					"",
					"Violations:",
					...violations.map((v) => `  - apps/web/src/${v.file}:${v.lines.join(",")}  [${v.rule}]`),
				].join("\n"),
			);
		}
	});

	it("ALLOWLIST entries reference existing files (no stale allowlist)", async () => {
		const stale: string[] = [];
		for (const rel of Object.keys(ALLOWLIST)) {
			if (!(await exists(join(SRC_ROOT, rel)))) stale.push(rel);
		}
		if (stale.length > 0) {
			expect.fail(
				[
					"Phase C route-proxy guard: ALLOWLIST has stale entries.",
					"Stale entries:",
					...stale.map((r) => `  - ${r}`),
				].join("\n"),
			);
		}
	});

	it("v1 catch-all delegates to forum-proxy-routes, which uses proxyRoute()", async () => {
		const missing: { file: string; reason: string }[] = [];

		for await (const { abs, rel } of walkSourceFiles(V1_ROUTES_DIR, isRouteFile)) {
			if (rel in ALLOWLIST) continue;
			const src = await readFile(abs, "utf8");
			const err =
				rel === CATCH_ALL_ROUTE
					? checkRequiredDelegation(rel, src, "@/lib/forum-proxy-routes", "forwardForumProxy")
					: checkRequiredDelegation(rel, src, "@/lib/forum-route-proxy", "proxyRoute");
			if (err) missing.push(err);
		}

		const dispatcherSrc = await readFile(join(SRC_ROOT, PROXY_DISPATCHER), "utf8");
		const dispatcherErr = checkRequiredDelegation(
			PROXY_DISPATCHER,
			dispatcherSrc,
			"@/lib/forum-route-proxy",
			"proxyRoute",
		);
		if (dispatcherErr) missing.push(dispatcherErr);

		if (missing.length > 0) {
			expect.fail(
				[
					"Phase C route-proxy guard: v1 route handlers must declare via `proxyRoute()` or register in `@/lib/forum-proxy-allowlist.ts`.",
					"",
					"Violations:",
					...missing.map((m) => `  - apps/web/src/${m.file}  [${m.reason}]`),
				].join("\n"),
			);
		}
	});
});
