import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

const dockerfile = readFileSync(new URL("../../Dockerfile", import.meta.url), "utf8");
const dockerignore = readFileSync(new URL("../../.dockerignore", import.meta.url), "utf8");
const pipeline = readFileSync(
	new URL("../../.github/workflows/pipeline.yml", import.meta.url),
	"utf8",
);

describe("Docker build runtimes", () => {
	test("pins Bun 1.5.0 for deps/builder and distroless nonroot runners for web and admin", () => {
		expect(dockerfile).toContain(
			"ARG BUN_STABLE_IMAGE=oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8",
		);
		expect(dockerfile).toMatch(
			/ARG DISTROLESS_BASE_IMAGE=gcr\.io\/distroless\/base-debian12:nonroot@sha256:[a-f0-9]{64}/,
		);
		expect(dockerfile).toMatch(
			/ARG DISTROLESS_CC_IMAGE=gcr\.io\/distroless\/cc-debian12:nonroot@sha256:[a-f0-9]{64}/,
		);
		expect(dockerfile).not.toContain("BUN_BUILD_IMAGE");
		expect(dockerfile).not.toContain("build-runtime");
		expect(dockerfile.match(/FROM \$\{BUN_STABLE_IMAGE\}/g)).toHaveLength(1);
		expect(dockerfile).toContain("FROM deps AS builder");
		expect(dockerfile).toContain("FROM ${DISTROLESS_CC_IMAGE} AS runner-web");
		expect(dockerfile).toContain("FROM ${DISTROLESS_BASE_IMAGE} AS runner-admin");
		expect(dockerfile).toContain("FROM runner-${APP} AS runner");

		const installPattern = /RUN (?:--mount=[^\n]+ \\\n\s+)?bun install --frozen-lockfile/g;
		const installs = dockerfile.match(installPattern) ?? [];
		expect(installs).toHaveLength(1);
		const stableInstall = dockerfile.search(installPattern);
		const appBuild = dockerfile.indexOf("bun run build:admin");
		const aotCompile = dockerfile.indexOf("bun build --compile --aot --trim");

		expect(stableInstall).toBeGreaterThan(-1);
		expect(appBuild).toBeGreaterThan(stableInstall);
		expect(aotCompile).toBeGreaterThan(appBuild);
	});

	test("compiles AOT binaries with externalized sharp on web and distroless entrypoints", () => {
		expect(dockerfile).toContain("--aot-allow-code-from-disk");
		expect(dockerfile).toContain("--external sharp");
		expect(dockerfile).toContain("ENV MALLOC_ARENA_MAX=2");
		expect(dockerfile).toContain("ENV NODE_PATH=/app/node_modules");
		expect(dockerfile).toContain('ENTRYPOINT ["/app/ellie"]');
		expect(dockerfile).not.toContain('CMD ["sh"');
		expect(dockerignore).toContain("!scripts/container-main.ts");
	});

	test("uses compiled binary probes instead of bun CLI inside distroless containers", () => {
		expect(pipeline).toContain("docker exec ellie-web /app/ellie --healthcheck");
		expect(pipeline).toContain("docker exec ellie-web /app/ellie --verify-statistics");
		expect(pipeline).toContain("docker exec ellie-admin /app/ellie --healthcheck");
		expect(pipeline).not.toContain("docker exec ellie-web bun");
		expect(pipeline).not.toContain("docker exec ellie-admin bun");
	});
});
