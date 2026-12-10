#!/usr/bin/env bun

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "bun";
import { findOpenPort } from "./lib/find-port";
import { initLocalD1, type Subprocess } from "./lib/local-d1";
import { startLocalWorker, stopLocalWorker, waitForWorker } from "./lib/local-worker";
import {
	classifyTestExit,
	parseAttempts,
	type RunnerOutcome,
	runWithRetries,
} from "./lib/runner-retry";
import { seedDailyStatistics } from "./lib/test-worker-vars";

const PREFERRED_PORT = 17031;
let TEST_PORT = PREFERRED_PORT;
let BASE_URL = `http://localhost:${TEST_PORT}`;
const WORKER_READY_TIMEOUT_MS = 60_000;
const DB_INIT_TIMEOUT_MS = 60_000;

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, "..");

const PERSIST_TO = ".wrangler/state/e2e";
const WRANGLER_CONFIG = "apps/worker/wrangler.toml";
const SEED_FILE = "scripts/seed-test-db.sql";
const WRANGLER_BIN = resolve(REPO_ROOT, "apps/worker/node_modules/.bin/wrangler");

let workerProcess: Subprocess | null = null;

async function startWorker(): Promise<void> {
	TEST_PORT = await findOpenPort([PREFERRED_PORT, 0]);
	BASE_URL = `http://localhost:${TEST_PORT}`;
	if (TEST_PORT !== PREFERRED_PORT) {
		console.log(
			`ℹ️  port ${PREFERRED_PORT} busy, using ${TEST_PORT} (L2_PORT env will be set so tests follow)`,
		);
	}
	workerProcess = startLocalWorker({
		persistTo: PERSIST_TO,
		port: TEST_PORT,
		repoRoot: REPO_ROOT,
		wranglerBin: WRANGLER_BIN,
		wranglerConfig: WRANGLER_CONFIG,
	});
	await waitForWorker(BASE_URL, workerProcess, WORKER_READY_TIMEOUT_MS);
	await seedDailyStatistics(BASE_URL);
}

function stopWorker(): void {
	stopLocalWorker(workerProcess);
	workerProcess = null;
}

async function runTests(): Promise<number> {
	console.log("🧪 Running integration tests…");
	const tests = spawn({
		cmd: [
			"bun",
			"test",
			"tests/integration/http/",
			"tests/integration/proxy/",
			"--timeout",
			"30000",
		],
		cwd: REPO_ROOT,
		stdout: "inherit",
		stderr: "inherit",
		stdin: "inherit",
		env: {
			...process.env,
			L2_PORT: String(TEST_PORT),
			API_KEY: "test-api-key",
			ADMIN_API_KEY: "test-admin-api-key",
			JWT_SECRET: "test-secret-key-for-jwt-hs256",
		},
	});

	const code = await tests.exited;
	return typeof code === "number" ? code : 1;
}

async function isWorkerAlive(): Promise<boolean> {
	try {
		const res = await fetch(`${BASE_URL}/api/live`);
		return res.ok;
	} catch {
		return false;
	}
}

async function runOnce(attempt: number, totalAttempts: number): Promise<RunnerOutcome> {
	console.log(`▶ L2 attempt ${attempt}/${totalAttempts}`);
	try {
		await initLocalD1({
			persistTo: PERSIST_TO,
			repoRoot: REPO_ROOT,
			wranglerBin: WRANGLER_BIN,
			wranglerConfig: WRANGLER_CONFIG,
			seedFile: SEED_FILE,
			timeoutMs: DB_INIT_TIMEOUT_MS,
		});
	} catch (err) {
		const reason = err instanceof Error ? err.message : String(err);
		return { kind: "setup-failure", reason };
	}

	try {
		await startWorker();
	} catch (err) {
		const reason = err instanceof Error ? err.message : String(err);
		return { kind: "worker-failure", reason };
	}

	const exitCode = await runTests();
	return classifyTestExit({
		exitCode,
		hasExited: () => workerProcess?.exitCode != null,
		exitCodeOfWorker: () => workerProcess?.exitCode ?? null,
		isAlive: isWorkerAlive,
	});
}

for (const sig of ["SIGINT", "SIGTERM"] as const) {
	process.on(sig, () => {
		stopWorker();
		process.exit(130);
	});
}

const totalAttempts = parseAttempts("L2_ATTEMPTS");
const exitCode = await runWithRetries({
	label: "L2",
	totalAttempts,
	runOnce,
	cleanup: stopWorker,
});
process.exit(exitCode);
