import { resolve } from "node:path";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

const persistPath = process.env.ELLIE_PERSIST_TO;

export default defineConfig({
	server: {
		cors: false,
	},
	resolve: {
		alias: {
			esbuild: resolve(import.meta.dirname, "src/lib/cap-optional-stub.ts"),
			"javascript-obfuscator": resolve(import.meta.dirname, "src/lib/cap-optional-stub.ts"),
		},
	},
	plugins: [
		cloudflare({
			...(persistPath ? { persistState: { path: persistPath } } : {}),
		}),
	],
});
