import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { notifyWebDisplayInvalidation } from "@/lib/web-memory-notify";

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
let fetchMock: ReturnType<typeof vi.fn>;
let warn: ReturnType<typeof vi.spyOn>;

function jsonResponse(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

beforeEach(() => {
	process.env.WEB_MEMORY_ADMIN_URL = "https://web.example.com";
	process.env.MEMORY_CACHE_ADMIN_KEY = "memory-key";
	fetchMock = vi.fn();
	globalThis.fetch = fetchMock as typeof fetch;
	warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
	globalThis.fetch = originalFetch;
	process.env.WEB_MEMORY_ADMIN_URL = originalEnv.WEB_MEMORY_ADMIN_URL;
	process.env.MEMORY_CACHE_ADMIN_KEY = originalEnv.MEMORY_CACHE_ADMIN_KEY;
	vi.restoreAllMocks();
});

describe("notifyWebDisplayInvalidation", () => {
	it("clears all display families in one stateless POST request", async () => {
		fetchMock.mockResolvedValueOnce(jsonResponse(200, { data: { ok: true } }));

		await notifyWebDisplayInvalidation();

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [postUrl, postOpts] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(String(postUrl)).toBe("https://web.example.com/api/internal/memory-cache");
		expect(postOpts.method).toBe("POST");
		expect((postOpts.headers as Record<string, string>)["X-Ellie-Memory-Key"]).toBe("memory-key");
		expect(JSON.parse(String(postOpts.body))).toEqual({ action: "clear" });
		expect(warn).not.toHaveBeenCalled();
	});

	it("warns and swallows when the clear request fails", async () => {
		fetchMock.mockResolvedValueOnce(jsonResponse(500, { error: { code: "UPSTREAM_UNAVAILABLE" } }));

		await expect(notifyWebDisplayInvalidation()).resolves.toBeUndefined();

		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(warn).toHaveBeenCalled();
	});

	it("warns and swallows on network rejection", async () => {
		fetchMock.mockRejectedValueOnce(new Error("connect ECONNREFUSED"));

		await expect(notifyWebDisplayInvalidation()).resolves.toBeUndefined();

		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(warn).toHaveBeenCalled();
	});

	it("is a silent no-op without configuration", async () => {
		delete process.env.WEB_MEMORY_ADMIN_URL;

		await notifyWebDisplayInvalidation();

		expect(fetchMock).not.toHaveBeenCalled();
		expect(warn).not.toHaveBeenCalled();
	});

	it("rejects a malformed web origin without any request", async () => {
		process.env.WEB_MEMORY_ADMIN_URL = "https://web.example.com/some/path";

		await notifyWebDisplayInvalidation();

		expect(fetchMock).not.toHaveBeenCalled();
	});
});
