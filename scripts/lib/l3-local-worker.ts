#!/usr/bin/env bun

import type { ChildProcess } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { initLocalD1 } from "./local-d1";
import { killTree, spawnDetached } from "./process-tree";
import { seedDailyStatistics, TEST_WORKER_VARS } from "./test-worker-vars";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(SCRIPT_DIR, "..", "..");

export const L3_WORKER_PORT = 8788;
export const L3_WORKER_URL = `http://localhost:${L3_WORKER_PORT}`;
const L3_PERSIST_TO = ".wrangler/state/l3";
const WRANGLER_CONFIG = "apps/worker/wrangler.toml";
const SEED_FILE = "scripts/seed-test-db.sql";
const WRANGLER_BIN = resolve(REPO_ROOT, "apps/worker/node_modules/.bin/wrangler");

const WORKER_READY_TIMEOUT_MS = 60_000;
const DB_INIT_TIMEOUT_MS = 60_000;

export const L3_API_KEY = "test-api-key";
export const L3_ADMIN_API_KEY = "test-admin-api-key";
export const L3_JWT_SECRET = "test-secret-key-for-jwt-hs256";

export type LocalWorkerHandle = {
	url: string;
	hasExited: () => boolean;
	exitCode: () => number | null;
	stop: () => Promise<void>;
};

async function waitForWorker(proc: ChildProcess): Promise<void> {
	const start = Date.now();
	while (Date.now() - start < WORKER_READY_TIMEOUT_MS) {
		if (proc.exitCode != null) {
			throw new Error(`L3 Worker exited prematurely with code ${proc.exitCode}`);
		}
		if (await isL3WorkerAlive()) {
			console.log(`✅ L3 Worker ready on port ${L3_WORKER_PORT}`);
			return;
		}
		await new Promise((r) => setTimeout(r, 500));
	}
	throw new Error(`L3 Worker did not become ready within ${WORKER_READY_TIMEOUT_MS}ms`);
}

export async function isL3WorkerAlive(): Promise<boolean> {
	try {
		const res = await fetch(`${L3_WORKER_URL}/api/live`, {
			signal: AbortSignal.timeout(3_000),
		});
		return res.ok;
	} catch {
		return false;
	}
}

export async function prepareLocalL3Database(): Promise<void> {
	await initLocalD1({
		persistTo: L3_PERSIST_TO,
		repoRoot: REPO_ROOT,
		wranglerBin: WRANGLER_BIN,
		wranglerConfig: WRANGLER_CONFIG,
		seedFile: SEED_FILE,
		timeoutMs: DB_INIT_TIMEOUT_MS,
	});
}

export async function startLocalL3WorkerProcess(): Promise<LocalWorkerHandle> {
	console.log(`🚀 Starting L3 Worker (wrangler dev --local) on port ${L3_WORKER_PORT}…`);
	const proc = spawnDetached(
		WRANGLER_BIN,
		[
			"dev",
			"-c",
			WRANGLER_CONFIG,
			"--port",
			String(L3_WORKER_PORT),
			"--local",
			"--persist-to",
			L3_PERSIST_TO,
			...Object.entries(TEST_WORKER_VARS).flatMap(([key, value]) => ["--var", `${key}:${value}`]),
		],
		{
			cwd: REPO_ROOT,
			env: { ...process.env, NODE_ENV: "test", CI: "true" },
		},
	);

	try {
		await waitForWorker(proc);
		await seedDailyStatistics(L3_WORKER_URL);
	} catch (err) {
		await killTree(proc, "L3 Worker (startup failure)");
		throw err;
	}

	let stopped = false;
	return {
		url: L3_WORKER_URL,
		hasExited: () => proc.exitCode != null,
		exitCode: () => proc.exitCode,
		async stop() {
			if (stopped) return;
			stopped = true;
			await killTree(proc, "L3 Worker");
		},
	};
}

export async function startLocalL3Worker(): Promise<LocalWorkerHandle> {
	await prepareLocalL3Database();
	return startLocalL3WorkerProcess();
}
