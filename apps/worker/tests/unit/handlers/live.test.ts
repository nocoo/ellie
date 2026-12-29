import { VERSION } from "@ellie/types";
import { describe, expect, it, vi } from "vitest";
import { live } from "../../../src/handlers/live";
import type { Env } from "../../../src/lib/env";
import { createMockKV } from "../../helpers";

describe("live handler", () => {
	const baseEnv: Env = {
		API_KEY: "test-api-key",
		DB: {} as D1Database,
		ENVIRONMENT: "test",
		JWT_SECRET: "test-secret",
		KV: createMockKV(),
	};

	const makeRequest = () => new Request("https://example.com/api/live");

	describe("when D1 is healthy", () => {
		const healthyDb = {
			prepare: vi.fn(() => ({
				first: vi.fn(() => Promise.resolve({ ok: 1 })),
			})),
		} as unknown as D1Database;

		const env = { ...baseEnv, DB: healthyDb };

		it("should return 200 with status ok and checks.db ok", async () => {
			const response = await live(makeRequest(), env);

			expect(response.status).toBe(200);
			const data = await response.json();
			expect(data.status).toBe("ok");
			expect(data.checks).toEqual({ db: "ok" });
			expect(data.version).toBe(VERSION);
			expect(data.version).toMatch(/^\d+\.\d+\.\d+$/);
		});

		it("should include database.connected true", async () => {
			const response = await live(makeRequest(), env);
			const data = await response.json();

			expect(data.database).toEqual({ connected: true });
		});

		it("should attest test mode only for a test Worker", async () => {
			const response = await live(makeRequest(), env);
			expect((await response.json()).environment).toBe("test");
		});

		it.each(["production", "development", ""])(
			"should omit test attestation in %s",
			async (environment) => {
				const response = await live(makeRequest(), { ...env, ENVIRONMENT: environment });
				expect(await response.json()).not.toHaveProperty("environment");
			},
		);

		it("should include component field as ellie-worker", async () => {
			const response = await live(makeRequest(), env);
			const data = await response.json();

			expect(data.component).toBe("ellie-worker");
		});

		it("should include ISO 8601 timestamp", async () => {
			const response = await live(makeRequest(), env);
			const data = await response.json();

			expect(data.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z$/);
		});

		it("should include uptime as a number", async () => {
			const response = await live(makeRequest(), env);
			const data = await response.json();

			expect(typeof data.uptime).toBe("number");
		});

		it("should return system1-live response headers", async () => {
			const response = await live(makeRequest(), env);

			expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
			expect(response.headers.get("Cache-Control")).toBe("no-store");
			expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
			expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
		});

		it("should include CORS headers", async () => {
			const response = await live(makeRequest(), env);

			expect(response.headers.get("Access-Control-Allow-Methods")).toBe(
				"GET, POST, PATCH, DELETE, OPTIONS",
			);
			expect(response.headers.get("Access-Control-Allow-Headers")).toBe(
				"Content-Type, Authorization, X-API-Key",
			);
		});

		it("should set Access-Control-Allow-Origin for allowed origin", async () => {
			const req = new Request("https://example.com/api/live", {
				headers: { Origin: "https://ellie.nocoo.cloud" },
			});
			const response = await live(req, env);

			expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://ellie.nocoo.cloud");
		});

		it("should not set Access-Control-Allow-Origin for disallowed origin", async () => {
			const req = new Request("https://example.com/api/live", {
				headers: { Origin: "https://evil.com" },
			});
			const response = await live(req, env);

			expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
		});

		it("should probe D1 with SELECT 1 AS ok", async () => {
			const firstSpy = vi.fn(() => Promise.resolve({ ok: 1 }));
			const prepareSpy = vi.fn(() => ({ first: firstSpy }));
			const db = { prepare: prepareSpy } as unknown as D1Database;

			await live(makeRequest(), { ...baseEnv, DB: db });

			expect(prepareSpy).toHaveBeenCalledWith("SELECT 1 AS ok");
			expect(firstSpy).toHaveBeenCalled();
		});
	});

	describe("when D1 is down", () => {
		const brokenDb = {
			prepare: vi.fn(() => ({
				first: vi.fn(() => Promise.reject(new Error("D1 connection failed"))),
			})),
		} as unknown as D1Database;

		const env = { ...baseEnv, DB: brokenDb };

		it("should return 503 with status down and checks.db error without leaking raw error", async () => {
			const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
			try {
				const response = await live(makeRequest(), env);

				expect(response.status).toBe(503);
				const data = await response.json();
				expect(data.status).toBe("down");
				expect(data.checks).toEqual({ db: "error" });
				expect(data.database).toEqual({ connected: false });
				expect(JSON.stringify(data)).not.toContain("D1 connection failed");
				expect(JSON.stringify(data)).not.toContain('"ok"');
				expect(errSpy).toHaveBeenCalledWith("live_check_db_failed", "D1 connection failed");
			} finally {
				errSpy.mockRestore();
			}
		});

		it("should return 503 when DB binding is missing", async () => {
			const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
			try {
				const response = await live(makeRequest(), {
					...baseEnv,
					DB: undefined as unknown as D1Database,
				});

				expect(response.status).toBe(503);
				const data = await response.json();
				expect(data.status).toBe("down");
				expect(data.checks).toEqual({ db: "error" });
				expect(data.database).toEqual({ connected: false });
				expect(errSpy).toHaveBeenCalledWith("live_check_missing_binding", "DB");
			} finally {
				errSpy.mockRestore();
			}
		});

		it("should return 503 when D1 returns unexpected probe row", async () => {
			const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
			try {
				const badRowDb = {
					prepare: vi.fn(() => ({
						first: vi.fn(() => Promise.resolve({ ok: 0 })),
					})),
				} as unknown as D1Database;
				const response = await live(makeRequest(), { ...baseEnv, DB: badRowDb });

				expect(response.status).toBe(503);
				const data = await response.json();
				expect(data.status).toBe("down");
				expect(data.checks).toEqual({ db: "error" });
			} finally {
				errSpy.mockRestore();
			}
		});

		it("should return 503 when D1 probe exceeds deadline", async () => {
			const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
			try {
				const hangingDb = {
					prepare: vi.fn(() => ({
						first: vi.fn(() => new Promise(() => {})),
					})),
				} as unknown as D1Database;
				const response = await live(makeRequest(), { ...baseEnv, DB: hangingDb }, 20);

				expect(response.status).toBe(503);
				const data = await response.json();
				expect(data.status).toBe("down");
				expect(data.checks).toEqual({ db: "error" });
				expect(errSpy).toHaveBeenCalledWith("live_check_db_failed", "live check timeout");
			} finally {
				errSpy.mockRestore();
			}
		});

		it("should still return system1-live headers on error", async () => {
			const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
			try {
				const response = await live(makeRequest(), env);

				expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
				expect(response.headers.get("Cache-Control")).toBe("no-store");
				expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
				expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
			} finally {
				errSpy.mockRestore();
			}
		});

		it("should still include CORS headers on error", async () => {
			const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
			try {
				const response = await live(makeRequest(), env);

				expect(response.headers.get("Access-Control-Allow-Methods")).toBe(
					"GET, POST, PATCH, DELETE, OPTIONS",
				);
			} finally {
				errSpy.mockRestore();
			}
		});

		it("should set Access-Control-Allow-Origin on error for allowed origin", async () => {
			const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
			try {
				const req = new Request("https://example.com/api/live", {
					headers: { Origin: "http://localhost:3000" },
				});
				const response = await live(req, env);

				expect(response.status).toBe(503);
				expect(response.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:3000");
			} finally {
				errSpy.mockRestore();
			}
		});
	});

	describe("when D1 throws non-Error", () => {
		const dbWithStringError = {
			prepare: vi.fn(() => ({
				first: vi.fn(() => Promise.reject("string error")),
			})),
		} as unknown as D1Database;

		const env = { ...baseEnv, DB: dbWithStringError };

		it("should handle non-Error throws gracefully", async () => {
			const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
			try {
				const response = await live(makeRequest(), env);

				expect(response.status).toBe(503);
				const data = await response.json();
				expect(data.status).toBe("down");
				expect(data.checks).toEqual({ db: "error" });
				expect(data.database).toEqual({ connected: false });
				expect(errSpy).toHaveBeenCalledWith("live_check_db_failed", "string error");
			} finally {
				errSpy.mockRestore();
			}
		});
	});
});
