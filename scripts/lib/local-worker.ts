/**
 * scripts/lib/local-worker — shared local cf dev worker lifecycle.
 *
 * Used by run-l2.ts / run-l3.ts / run-l3-admin.ts. Test-mode worker vars
 * are configured in apps/worker/cloudflare.config.ts under `ctx.mode === "test"`,
 * matching TEST_WORKER_VARS in scripts/lib/test-worker-vars.ts.
 *
 * See docs/23-local-test-stack.md §2.5 (review v4 #1) for why
 * ENVIRONMENT:test and ALLOWED_ORIGINS:* are mandatory.
 */

import { resolve } from "node:path";
import { type Subprocess, spawn } from "bun";
import { TEST_WORKER_VARS } from "./test-worker-vars";

export { TEST_WORKER_VARS };

export interface LocalWorkerOptions {
	/** Path (relative to repoRoot, or absolute) of the local persist state dir. */
	persistTo: string;
	/** Port for the cf dev server. */
	port: number;
	/** Repo root. Absolute. */
	repoRoot: string;
	/** Path to cf binary. Absolute. */
	cfBin: string;
	/** Worker package directory (relative to repoRoot). Default "apps/worker". */
	workerDir?: string;
}

/**
 * Spawn `cf dev --mode test -- --host 127.0.0.1 --port <port> --strictPort`
 * with `ELLIE_PERSIST_TO` pointing at the isolated state directory.
 */
export function startLocalWorker(opts: LocalWorkerOptions): Subprocess {
	const workerCwd = resolve(opts.repoRoot, opts.workerDir ?? "apps/worker");
	const persistAbs = resolve(opts.repoRoot, opts.persistTo);

	console.log(`🚀 Starting Worker (cf dev --mode test) on port ${opts.port}…`);
	const proc = spawn({
		cmd: [
			opts.cfBin,
			"dev",
			"--mode",
			"test",
			"--",
			"--host",
			"127.0.0.1",
			"--port",
			String(opts.port),
			"--strictPort",
		],
		cwd: workerCwd,
		stdout: "inherit",
		stderr: "inherit",
		env: {
			...process.env,
			NODE_ENV: "test",
			ELLIE_PERSIST_TO: persistAbs,
		},
	});

	return proc;
}

/**
 * Poll `<baseUrl>/api/live` until 200 (or proc exits). Throws on timeout
 * or if the worker process exits prematurely.
 */
export async function waitForWorker(
	baseUrl: string,
	proc: Subprocess,
	timeoutMs = 60_000,
	pollIntervalMs = 500,
): Promise<void> {
	const start = Date.now();
	while (Date.now() - start < timeoutMs) {
		if (proc.exitCode != null) {
			throw new Error(`Worker exited prematurely with code ${proc.exitCode}`);
		}
		try {
			const res = await fetch(`${baseUrl}/api/live`);
			if (res.ok) {
				console.log(`✅ Worker ready at ${baseUrl}`);
				return;
			}
		} catch {
			// not ready yet
		}
		await new Promise((r) => setTimeout(r, pollIntervalMs));
	}
	throw new Error(`Worker did not become ready within ${timeoutMs}ms at ${baseUrl}`);
}

export function stopLocalWorker(proc: Subprocess | null): void {
	if (!proc) return;
	console.log("🛑 Stopping Worker…");
	try {
		proc.kill();
	} catch {
		// ignore
	}
}
