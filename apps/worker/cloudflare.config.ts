import { bindings, defineConfig, exports, triggers } from "cf/config";

export default defineConfig((ctx) => {
	const isTest = ctx.mode === "test";

	return {
		worker: {
			name: "ellie",
			compatibilityDate: "2024-09-23",
			compatibilityFlags: ["nodejs_compat"],
			entrypoint: "src/entry.ts",
			workersDev: false,
			previewUrls: false,
			domains: ["ellie.worker.hexly.ai"],
			triggers: [
				triggers.scheduled({
					schedule: "0 19 * * *",
				}),
			],
			env: {
				ENVIRONMENT: bindings.text(isTest ? "test" : "production"),
				ALLOWED_ORIGINS: bindings.text(isTest ? "*" : "https://ellie.worker.hexly.ai"),
				DOVE_BASE_URL: bindings.text("https://dove.hexly.ai"),
				DOVE_PROJECT_ID: bindings.text("vKOrSPha4wtzkWlJSAV8d"),
				DOVE_TEMPLATE_SLUG: bindings.text("verify-email"),
				...(isTest
					? {
							API_KEY: bindings.text("test-api-key"),
							ADMIN_API_KEY: bindings.text("test-admin-api-key"),
							JWT_SECRET: bindings.text("test-secret-key-for-jwt-hs256"),
							WEB_STATISTICS_WRITE_KEY: bindings.text("test-web-statistics-write-key"),
							DOVE_WEBHOOK_TOKEN: bindings.text("test-token-not-real"),
							CAP_SECRET: bindings.text("test-cap-secret-16"),
						}
					: {}),
				DB: bindings.d1({
					name: "tongjinet-db",
					id: "2b4bbcda-6a08-45bf-bbde-badfa4d73c8f",
				}),
				KV: bindings.kv({
					id: "9506856500c34ceb82ab989063962a6d",
				}),
				R2: bindings.r2({
					name: "tongjinet",
				}),
			},
			exports: {
				TodayVisitsMemory: exports.durableObject({
					state: "deleted",
				}),
			},
		},
	};
});
