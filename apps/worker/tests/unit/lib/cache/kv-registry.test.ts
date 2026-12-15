import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
	KV_PUT_PREFIX_ALLOWLIST,
	KV_REGISTRY,
	resolveFamilyForKey,
} from "../../../../src/lib/cache/kv-registry";

const SRC_ROOT = join(__dirname, "../../../../src");

function walk(dir: string, out: string[] = []): string[] {
	for (const entry of readdirSync(dir)) {
		const full = join(dir, entry);
		const st = statSync(full);
		if (st.isDirectory()) walk(full, out);
		else if (entry.endsWith(".ts")) out.push(full);
	}
	return out;
}

const KV_OP_RE =
	/env\.KV\.(?:put|delete|get|getWithMetadata)\s*\(\s*(?:"([^"]+)"|`([^`${}]+)(?:\$\{|`))/g;

function extractPrefixes(source: string): string[] {
	const found: string[] = [];
	for (const m of source.matchAll(KV_OP_RE)) {
		const literal = m[1] ?? m[2];
		if (literal) found.push(literal);
	}
	return found;
}

describe("kv-registry — declarative invariants", () => {
	it("every allowlist prefix has a registry family with that listPrefix", () => {
		const registryPrefixes = new Set(KV_REGISTRY.map((s) => s.listPrefix));
		for (const prefix of KV_PUT_PREFIX_ALLOWLIST) {
			const owner = KV_REGISTRY.find(
				(s) => s.listPrefix === prefix || prefix.startsWith(s.listPrefix),
			);
			expect(owner, `allowlist prefix "${prefix}" has no registry family`).toBeTruthy();
			void registryPrefixes;
		}
	});

	it("each family.listPrefix resolves back to that family", () => {
		for (const spec of KV_REGISTRY) {
			const probe = spec.keyKind === "exact" ? spec.listPrefix : `${spec.listPrefix}__probe__`;
			const resolved = resolveFamilyForKey(probe);
			expect(resolved?.family).toBe(spec.family);
		}
	});

	it("gen:thread:list:all exposes bump-thread-list-all", async () => {
		const allGen = KV_REGISTRY.find((s) => s.family === "gen:thread:list:all");
		expect(allGen?.refresh.kind).toBe("bump-thread-list-all");
	});

	it("thread:list:gen:all is explicitly listed in the put-prefix allowlist", () => {
		expect(KV_PUT_PREFIX_ALLOWLIST).toContain("thread:list:gen:all");
	});

	it("singleton (exact) prefixes do not swallow siblings", () => {
		const sibling = resolveFamilyForKey("settings:all:v2:something");
		expect(sibling?.family).not.toBe("settings:all");
	});

	it.each([
		"forum:summary:v2",
		"forum:meta:v2",
		"thread:count",
		"thread:stats",
		"public-stats",
		"online",
		"activity_throttle",
		"monitor:overview",
		"monitor:metrics:recent",
		"monitor:metrics:history",
		"thread:list:v2",
		"stats:today_posts",
		"stats:today_date",
		"user:mini:v2",
		"settings:all:v2",
		"admin:display",
		"admin:analytics",
		"admin:settings",
		"admin:users:staff",
		"admin:thread-types",
		"admin:entity:count",
		"admin:entity:list",
		"admin:entity:detail",
		"gen:stats:reports",
		"gen:admin:entity",
		"refresh",
		"email_verify",
		"email_verify_lock",
	])("does not register retired family %s", (family) => {
		expect(KV_REGISTRY.some((entry) => entry.family === family)).toBe(false);
	});

	it("thread:list:gen:all routes to the global gen family, not per-forum", () => {
		const all = resolveFamilyForKey("thread:list:gen:all");
		expect(all?.family).toBe("gen:thread:list:all");
		const perForum = resolveFamilyForKey("thread:list:gen:42");
		expect(perForum?.family).toBe("gen:thread:list:per-forum");
	});

	it("session/rate-limit/throttle families with no-read values do not expose typed mutations", () => {
		for (const spec of KV_REGISTRY) {
			if (
				spec.valueSensitivity === "no-read" &&
				(spec.category === "session" ||
					spec.category === "rate-limit" ||
					spec.category === "throttle")
			) {
				expect(
					spec.refresh.kind,
					`family ${spec.family} must declare refresh: { kind: "none" }`,
				).toBe("none");
			}
		}
	});

	it("hidden-name families never expose typed mutations either", () => {
		for (const spec of KV_REGISTRY) {
			if (spec.nameSensitivity === "hide") {
				expect(
					spec.refresh.kind,
					`hidden-name family ${spec.family} must declare refresh: { kind: "none" }`,
				).toBe("none");
			}
		}
	});

	it("declared TTLs match the runtime constants", () => {
		const expected: Record<string, number | "sticky" | "variable"> = {
			"forum:tree:v2": 3_600,
			"user:mini:v3": 86_400,
			"digest:stats": 86400,
			"digest:filters": 86400,
			"settings:all": 86_400,
			"login-ip": 3_600,
			"login-lockout-ip": 86_400,
			"reg-ip": 60,
			"chk-usr-ip": 60,
		};
		for (const [family, ttl] of Object.entries(expected)) {
			const spec = KV_REGISTRY.find((s) => s.family === family);
			expect(spec, `family ${family} missing from registry`).toBeDefined();
			expect(spec?.ttl, `family ${family} TTL drift`).toBe(ttl);
		}
	});
});

describe("kv-registry — architecture guard", () => {
	it("ip-lookup family is registered, allowlisted, and documented in docs/20", () => {
		const spec = KV_REGISTRY.find((s) => s.family === "ip-lookup");
		expect(spec, "ip-lookup family missing from KV_REGISTRY").toBeDefined();
		expect(spec?.listPrefix).toBe("ip-lookup:");
		expect(spec?.ttl).toBe(86_400);
		expect(KV_PUT_PREFIX_ALLOWLIST).toContain("ip-lookup:");

		const docsPath = resolve(SRC_ROOT, "../../../docs/20-worker-kv-reference.md");
		const docs = readFileSync(docsPath, "utf8");
		expect(docs.includes("`ip-lookup:<ip>`")).toBe(true);
	});

	it("every literal KV-key prefix in apps/worker/src is covered by KV_PUT_PREFIX_ALLOWLIST", () => {
		const files = walk(SRC_ROOT);
		const found = new Set<string>();
		for (const file of files) {
			const source = readFileSync(file, "utf8");
			for (const prefix of extractPrefixes(source)) {
				found.add(prefix);
			}
		}
		const orphans: string[] = [];
		for (const prefix of found) {
			const covered = KV_PUT_PREFIX_ALLOWLIST.some((allowed) => prefix.startsWith(allowed));
			if (!covered) orphans.push(prefix);
		}
		expect(
			orphans,
			`Found KV key prefixes used in apps/worker/src that are not in KV_PUT_PREFIX_ALLOWLIST.\nEither:\n  (a) add a family to KV_REGISTRY and the prefix to KV_PUT_PREFIX_ALLOWLIST, or\n  (b) add the prefix to KV_PUT_PREFIX_OUT_OF_SCOPE with a comment explaining why.\n\nOrphan prefixes:\n${orphans.map((p) => `  - "${p}"`).join("\n")}`,
		).toEqual([]);
	});
});
