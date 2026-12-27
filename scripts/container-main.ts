import { join } from "node:path";

declare const __ELLIE_VERSION__: string | undefined;

export type EllieApp = "web" | "admin";

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface ContainerDeps {
	env?: Record<string, string | undefined>;
	fetchFn?: FetchLike;
	startServer?: (app: EllieApp) => void | Promise<void>;
	stdout?: (line: string) => void;
	stderr?: (line: string) => void;
	version?: string;
}

export function resolveAppName(env: Record<string, string | undefined> = process.env): EllieApp {
	return env.ELLIE_APP === "admin" ? "admin" : "web";
}

export function resolvePort(
	app: EllieApp,
	env: Record<string, string | undefined> = process.env,
): number {
	const raw = env.PORT;
	if (raw) {
		const parsed = Number.parseInt(raw, 10);
		if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) {
			return parsed;
		}
	}
	return app === "admin" ? 7032 : 7031;
}

export async function runHealthcheck(deps: ContainerDeps = {}): Promise<number> {
	const env = deps.env ?? process.env;
	const fetchFn = deps.fetchFn ?? fetch;
	const app = resolveAppName(env);
	const port = resolvePort(app, env);

	try {
		const response = await fetchFn(`http://127.0.0.1:${port}/api/live`, {
			signal: AbortSignal.timeout(5_000),
		});
		return response.ok ? 0 : 1;
	} catch {
		return 1;
	}
}

export async function runVerifyStatistics(deps: ContainerDeps = {}): Promise<number> {
	const env = deps.env ?? process.env;
	const fetchFn = deps.fetchFn ?? fetch;
	const stdout = deps.stdout ?? ((line: string) => console.log(line));
	const stderr = deps.stderr ?? ((line: string) => console.error(line));

	const origin = env.WORKER_API_URL;
	const key = env.WEB_STATISTICS_WRITE_KEY;
	if (!origin || !key) {
		stderr("Daily statistics transport is not configured");
		return 1;
	}

	try {
		const response = await fetchFn(new URL("/api/internal/statistics/snapshot", origin), {
			headers: { "X-Ellie-Statistics-Key": key },
			signal: AbortSignal.timeout(10_000),
		});
		if (!response.ok) {
			stderr("Daily statistics snapshot is unavailable");
			return 1;
		}
		const payload = (await response.json()) as { data?: unknown } | null;
		if (!payload?.data) {
			stderr("Daily statistics snapshot is unavailable");
			return 1;
		}
		stdout("Daily statistics snapshot verified");
		return 0;
	} catch (error) {
		stderr(error instanceof Error ? error.message : "Daily statistics snapshot is unavailable");
		return 1;
	}
}

function defaultStartServer(app: EllieApp): void {
	const serverEntry = join(import.meta.dirname, "apps", app, "server.js");
	require(serverEntry);
}

export async function runContainerMain(
	argv: readonly string[],
	deps: ContainerDeps = {},
): Promise<number | null> {
	const env = deps.env ?? process.env;
	const stdout = deps.stdout ?? ((line: string) => console.log(line));
	const app = resolveAppName(env);

	if (argv.includes("--healthcheck")) {
		return runHealthcheck(deps);
	}

	if (argv.includes("--verify-statistics")) {
		return runVerifyStatistics(deps);
	}

	if (argv.includes("--version")) {
		const version =
			deps.version ?? (typeof __ELLIE_VERSION__ === "string" ? __ELLIE_VERSION__ : "dev");
		stdout(`ellie-${app} ${version}`);
		return 0;
	}

	const startServer = deps.startServer ?? defaultStartServer;
	await startServer(app);
	return null;
}

if (import.meta.main) {
	runContainerMain(process.argv.slice(2))
		.then((exitCode) => {
			if (exitCode !== null) {
				process.exit(exitCode);
			}
		})
		.catch((error) => {
			console.error(error);
			process.exit(1);
		});
}
