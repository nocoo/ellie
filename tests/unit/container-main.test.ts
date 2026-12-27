import { describe, expect, test } from "bun:test";
import {
	type FetchLike,
	resolveAppName,
	resolvePort,
	runContainerMain,
	runHealthcheck,
	runVerifyStatistics,
} from "../../scripts/container-main";

describe("container-main", () => {
	test("resolves app name and default ports", () => {
		expect(resolveAppName({})).toBe("web");
		expect(resolveAppName({ ELLIE_APP: "web" })).toBe("web");
		expect(resolveAppName({ ELLIE_APP: "admin" })).toBe("admin");

		expect(resolvePort("web", {})).toBe(7031);
		expect(resolvePort("admin", {})).toBe(7032);
		expect(resolvePort("web", { PORT: "8080" })).toBe(8080);
		expect(resolvePort("admin", { PORT: "invalid" })).toBe(7032);
		expect(resolvePort("web", { PORT: "99999" })).toBe(7031);
	});

	test("--healthcheck probes localhost /api/live on resolved port", async () => {
		const requestedUrls: string[] = [];
		const okFetch: FetchLike = async (input) => {
			requestedUrls.push(String(input));
			return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
		};

		expect(
			await runContainerMain(["--healthcheck"], {
				env: { ELLIE_APP: "web" },
				fetchFn: okFetch,
			}),
		).toBe(0);
		expect(
			await runContainerMain(["--healthcheck"], {
				env: { ELLIE_APP: "admin" },
				fetchFn: okFetch,
			}),
		).toBe(0);
		expect(requestedUrls).toEqual([
			"http://127.0.0.1:7031/api/live",
			"http://127.0.0.1:7032/api/live",
		]);

		const failFetch: FetchLike = async () => new Response("fail", { status: 503 });
		expect(await runHealthcheck({ env: { PORT: "7031" }, fetchFn: failFetch })).toBe(1);

		const throwFetch: FetchLike = async () => {
			throw new Error("ECONNREFUSED");
		};
		expect(await runHealthcheck({ env: { PORT: "7031" }, fetchFn: throwFetch })).toBe(1);
	});

	test("--verify-statistics validates snapshot transport and payload", async () => {
		const stderr: string[] = [];
		const stdout: string[] = [];

		expect(
			await runVerifyStatistics({
				env: {},
				stderr: (line) => stderr.push(line),
			}),
		).toBe(1);
		expect(stderr.at(-1)).toContain("not configured");

		const headersSeen: string[] = [];
		const okFetch: FetchLike = async (input, init) => {
			expect(String(input)).toBe("https://worker.example/api/internal/statistics/snapshot");
			const headers = new Headers(init?.headers);
			headersSeen.push(headers.get("X-Ellie-Statistics-Key") ?? "");
			return Response.json({ data: { date: "2026-12-27" } });
		};

		expect(
			await runContainerMain(["--verify-statistics"], {
				env: {
					WORKER_API_URL: "https://worker.example",
					WEB_STATISTICS_WRITE_KEY: "secret-key",
				},
				fetchFn: okFetch,
				stdout: (line) => stdout.push(line),
				stderr: (line) => stderr.push(line),
			}),
		).toBe(0);
		expect(headersSeen).toEqual(["secret-key"]);
		expect(stdout).toEqual(["Daily statistics snapshot verified"]);

		const emptyFetch: FetchLike = async () => Response.json({ data: null });
		expect(
			await runVerifyStatistics({
				env: {
					WORKER_API_URL: "https://worker.example",
					WEB_STATISTICS_WRITE_KEY: "secret-key",
				},
				fetchFn: emptyFetch,
				stderr: (line) => stderr.push(line),
			}),
		).toBe(1);

		const badStatusFetch: FetchLike = async () => new Response("err", { status: 500 });
		expect(
			await runVerifyStatistics({
				env: {
					WORKER_API_URL: "https://worker.example",
					WEB_STATISTICS_WRITE_KEY: "secret-key",
				},
				fetchFn: badStatusFetch,
				stderr: (line) => stderr.push(line),
			}),
		).toBe(1);
	});

	test("--version prints app and version and default starts server", async () => {
		const out: string[] = [];
		expect(
			await runContainerMain(["--version"], {
				env: { ELLIE_APP: "admin" },
				version: "1.15.7",
				stdout: (line) => out.push(line),
			}),
		).toBe(0);
		expect(out).toEqual(["ellie-admin 1.15.7"]);

		const started: string[] = [];
		expect(
			await runContainerMain([], {
				env: { ELLIE_APP: "web" },
				startServer: (app) => {
					started.push(app);
				},
			}),
		).toBeNull();
		expect(started).toEqual(["web"]);
	});
});
