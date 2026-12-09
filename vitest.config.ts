import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		alias: {
			"@": resolve(__dirname, "apps/web/src"),
			"server-only": resolve(__dirname, "tests/stubs/server-only.ts"),
		},
	},
	test: {
		allowOnly: false,
		passWithNoTests: false,
		pool: "threads",
		isolate: false,
		chaiConfig: { includeStack: false, truncateThreshold: 200 },
		projects: [
			"apps/worker",
			"apps/web",
			"apps/admin",
			"packages/shared",
			"packages/test-mocks",
			"packages/types",
			{
				extends: true,
				test: {
					name: "root",
					include: ["tests/unit/**/*.test.ts"],
					exclude: ["tests/unit/migration-safety.test.ts"],
					environment: "node",
				},
			},
		],
	},
});
