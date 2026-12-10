#!/usr/bin/env bun

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
	L3_ADMIN_API_KEY,
	L3_API_KEY,
	L3_JWT_SECRET,
	L3_WORKER_URL,
	REPO_ROOT,
} from "./lib/l3-local-worker";
import { runL3Suite } from "./lib/l3-runner";

const TEST_PORT = 7032;
const BASE_URL = `http://localhost:${TEST_PORT}`;
const TEST_ADMIN_EMAIL_DEFAULT = "e2e-admin@test.local";

async function loadEnvFile(path: string): Promise<void> {
	if (!existsSync(path)) {
		console.log(`   skip (not found): ${path}`);
		return;
	}
	const text = await Bun.file(path).text();
	let count = 0;
	for (const rawLine of text.split("\n")) {
		const line = rawLine.trim();
		if (!line || line.startsWith("#")) continue;
		const eq = line.indexOf("=");
		if (eq === -1) continue;
		const key = line.slice(0, eq).trim();
		let value = line.slice(eq + 1).trim();
		if (
			(value.startsWith('"') && value.endsWith('"')) ||
			(value.startsWith("'") && value.endsWith("'"))
		) {
			value = value.slice(1, -1);
		}
		process.env[key] = value;
		count += 1;
	}
	console.log(`   loaded ${count} vars from ${path}`);
}

async function loadEnv(): Promise<void> {
	console.log("📦 Loading admin env files (optional overrides)…");
	for (const rel of [".env.local", ".env.test", "apps/admin/.env.local", "apps/admin/.env.test"]) {
		await loadEnvFile(resolve(REPO_ROOT, rel));
	}
}

function resolveAdminEnv(): { email: string; whitelist: string } {
	const email = (process.env.E2E_ADMIN_EMAIL ?? TEST_ADMIN_EMAIL_DEFAULT).trim().toLowerCase();
	const declared = (process.env.ADMIN_EMAILS ?? "")
		.split(",")
		.map((e) => e.trim().toLowerCase())
		.filter(Boolean);
	if (!declared.includes(email)) declared.push(email);
	const whitelist = declared.join(",");
	console.log(`   ✅ admin email "${email}" present in ADMIN_EMAILS whitelist`);
	return { email, whitelist };
}

await loadEnv();
const adminEnv = resolveAdminEnv();

runL3Suite({
	label: "L3 admin",
	appDir: "apps/admin",
	port: TEST_PORT,
	readyPath: "/login",
	defaultSpecArg: "tests/e2e/bdd/admin/",
	serverEnv: {
		NODE_ENV: "test",
		WORKER_API_URL: L3_WORKER_URL,
		FORUM_API_KEY: L3_API_KEY,
		ADMIN_API_KEY: L3_ADMIN_API_KEY,
		AUTH_SECRET: L3_JWT_SECRET,
		JWT_SECRET: L3_JWT_SECRET,
		// Force HTTP mode so Auth.js matches the unprefixed cookie injected by admin fixtures.
		AUTH_URL: BASE_URL,
		ADMIN_EMAILS: adminEnv.whitelist,
		E2E_ADMIN_EMAIL: adminEnv.email,
	},
	playwrightEnv: {
		NODE_ENV: "test",
		PLAYWRIGHT_BASE_URL: BASE_URL,
		AUTH_SECRET: L3_JWT_SECRET,
		ADMIN_EMAILS: adminEnv.whitelist,
		E2E_ADMIN_EMAIL: adminEnv.email,
	},
});
