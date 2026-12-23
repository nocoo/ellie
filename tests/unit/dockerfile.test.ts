import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const dockerfile = readFileSync(new URL("../../Dockerfile", import.meta.url), "utf8");

describe("Docker build runtimes", () => {
	test("pins production Bun to 1.5.0 across deps, builder, and runner", () => {
		expect(dockerfile).toContain(
			"ARG BUN_STABLE_IMAGE=oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8",
		);
		expect(dockerfile).not.toContain("BUN_BUILD_IMAGE");
		expect(dockerfile).not.toContain("build-runtime");
		expect(dockerfile.match(/FROM \$\{BUN_STABLE_IMAGE\}/g)).toHaveLength(2);
		expect(dockerfile).toContain("FROM deps AS builder");

		const installPattern = /RUN (?:--mount=[^\n]+ \\\n\s+)?bun install --frozen-lockfile/g;
		const installs = dockerfile.match(installPattern) ?? [];
		expect(installs).toHaveLength(1);
		const stableInstall = dockerfile.search(installPattern);
		const appBuild = dockerfile.indexOf("bun run build:admin");

		expect(stableInstall).toBeGreaterThan(-1);
		expect(appBuild).toBeGreaterThan(stableInstall);
	});
});
