import type { ChildProcess } from "node:child_process";
import { resolve } from "node:path";
import {
	isL3WorkerAlive,
	type LocalWorkerHandle,
	prepareLocalL3Database,
	REPO_ROOT,
	startLocalL3WorkerProcess,
} from "./l3-local-worker";
import { killTree, spawnDetached } from "./process-tree";
import { type GuardedPlaywrightResult, runPlaywrightGuarded } from "./run-playwright-guarded";
import {
	classifyTestExit,
	parseAttempts,
	type RunnerOutcome,
	runWithRetries,
} from "./runner-retry";

const SERVER_READY_TIMEOUT_MS = 90_000;

export interface L3SuiteConfig {
	label: string;
	appDir: string;
	port: number;
	readyPath?: string;
	prewarmRoutes?: readonly string[];
	defaultSpecArg: string;
	serverEnv: Record<string, string | undefined>;
	playwrightEnv?: Record<string, string | undefined>;
}

export async function runL3Suite(config: L3SuiteConfig): Promise<never> {
	const baseUrl = `http://localhost:${config.port}`;
	const readyPath = config.readyPath ?? "/";
	// Skip the `bun run dev → bun run --filter ... dev` wrapper chain and invoke
	// next directly so killTree() reaches the forked next-server worker.
	const nextBin = resolve(REPO_ROOT, config.appDir, "node_modules/.bin/next");

	let serverProcess: ChildProcess | null = null;
	let workerHandle: LocalWorkerHandle | null = null;

	async function waitForServer(): Promise<void> {
		const start = Date.now();
		while (Date.now() - start < SERVER_READY_TIMEOUT_MS) {
			if (serverProcess?.exitCode != null) {
				throw new Error(
					`${config.label} dev server exited prematurely with code ${serverProcess.exitCode}`,
				);
			}
			try {
				const res = await fetch(`${baseUrl}${readyPath}`);
				if (res.ok || res.status === 404) {
					console.log(`✅ ${config.label} dev server ready at ${baseUrl} (status ${res.status})`);
					return;
				}
			} catch {
				// not ready yet
			}
			await new Promise((r) => setTimeout(r, 500));
		}
		throw new Error(
			`${config.label} dev server did not become ready within ${SERVER_READY_TIMEOUT_MS}ms`,
		);
	}

	async function startServer(): Promise<void> {
		console.log(`🚀 Starting ${config.label} Next.js on port ${config.port}…`);
		serverProcess = spawnDetached(nextBin, ["dev", "--turbopack", "-p", String(config.port)], {
			cwd: resolve(REPO_ROOT, config.appDir),
			env: { ...process.env, ...config.serverEnv },
		});
		await waitForServer();
	}

	async function stopServer(): Promise<void> {
		if (!serverProcess) return;
		await killTree(serverProcess, `Next.js dev server (${config.label})`);
		serverProcess = null;
	}

	async function prewarm(): Promise<void> {
		const routes = config.prewarmRoutes;
		if (!routes || routes.length === 0) return;
		const started = Date.now();
		console.log("🔥 Prewarming routes…");
		await Promise.all(
			routes.map(async (route) => {
				try {
					const res = await fetch(`${baseUrl}${route}`, { signal: AbortSignal.timeout(20_000) });
					console.log(`   ${route} → ${res.status}`);
				} catch (err) {
					console.log(`   ${route} → ${err instanceof Error ? err.message : err}`);
				}
			}),
		);
		console.log(`   prewarm done in ${Date.now() - started}ms`);
	}

	async function runPlaywright(): Promise<GuardedPlaywrightResult> {
		console.log(`🎭 Running Playwright (${config.label})…`);
		const handle = workerHandle;
		const extraArgs = process.argv.slice(2);
		const hasSpecFilter = extraArgs.some((arg) => !arg.startsWith("-"));
		return runPlaywrightGuarded({
			cwd: REPO_ROOT,
			env: config.playwrightEnv ? { ...process.env, ...config.playwrightEnv } : process.env,
			args: [
				"-c",
				"playwright.config.ts",
				"--project=chromium",
				...(hasSpecFilter ? [] : [config.defaultSpecArg]),
				...extraArgs,
			],
			isWorkerHealthy: async () => {
				if (!handle || handle.hasExited()) return false;
				return isL3WorkerAlive();
			},
		});
	}

	async function cleanup(): Promise<void> {
		await stopServer();
		if (workerHandle) {
			await workerHandle.stop();
			workerHandle = null;
		}
	}

	async function runOnce(attempt: number, totalAttempts: number): Promise<RunnerOutcome> {
		console.log(`▶ ${config.label} attempt ${attempt}/${totalAttempts}`);

		try {
			await prepareLocalL3Database();
		} catch (err) {
			const reason = err instanceof Error ? err.message : String(err);
			return { kind: "setup-failure", reason };
		}

		try {
			workerHandle = await startLocalL3WorkerProcess();
		} catch (err) {
			const reason = err instanceof Error ? err.message : String(err);
			return { kind: "worker-failure", reason };
		}

		try {
			await startServer();
			await prewarm();
		} catch (err) {
			const reason = err instanceof Error ? err.message : String(err);
			return { kind: "setup-failure", reason: `dev server: ${reason}` };
		}

		const pw = await runPlaywright();
		if (pw.kind === "worker-aborted") {
			return { kind: "worker-failure", reason: pw.reason };
		}
		const handle = workerHandle;
		return classifyTestExit({
			exitCode: pw.code,
			hasExited: () => handle?.hasExited() ?? true,
			exitCodeOfWorker: () => handle?.exitCode() ?? null,
			isAlive: isL3WorkerAlive,
		});
	}

	for (const sig of ["SIGINT", "SIGTERM"] as const) {
		process.on(sig, () => {
			cleanup().finally(() => process.exit(130));
		});
	}

	const totalAttempts = parseAttempts("L3_ATTEMPTS");
	const exitCode = await runWithRetries({
		label: config.label,
		totalAttempts,
		runOnce,
		cleanup,
	});
	process.exit(exitCode);
}
