import { describe, expect, it, vi } from "vitest";
import nextConfig from "../../next.config";

describe("web nextConfig security headers", () => {
	it("sets required security headers and omits X-XSS-Protection", async () => {
		const rules = await nextConfig.headers?.();
		const catchAll = rules?.find((r) => r.source === "/:path*");
		expect(catchAll).toBeDefined();

		const byKey = new Map((catchAll?.headers ?? []).map((h) => [h.key, h.value]));
		expect(byKey.has("X-XSS-Protection")).toBe(false);
		expect(byKey.get("X-Frame-Options")).toBe("DENY");
		expect(byKey.get("X-Content-Type-Options")).toBe("nosniff");
		expect(byKey.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
		expect(byKey.get("Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=()");
		expect(byKey.get("Strict-Transport-Security")).toBe("max-age=31536000");
		expect(byKey.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
		expect(byKey.get("Cross-Origin-Resource-Policy")).toBe("same-origin");

		const csp = byKey.get("Content-Security-Policy") ?? "";
		expect(csp).toContain("'wasm-unsafe-eval'");
		expect(csp).toContain("worker-src 'self' blob:");
		expect(csp).toContain("https://track-collect.nocoo.cloud");
		expect(csp).toContain("https://cdn.jsdelivr.net/npm/@cap.js/");
		const scriptSrcDirective = csp.split("; ").find((d) => d.startsWith("script-src ")) ?? "";
		expect(scriptSrcDirective).not.toContain("cdn.jsdelivr.net");
		expect(csp).toContain("frame-ancestors 'none'");
		expect(csp).toContain("object-src 'none'");
	});

	it("excludes dev-only eval and websocket directives in production", async () => {
		vi.stubEnv("NODE_ENV", "production");
		try {
			const rules = await nextConfig.headers?.();
			const catchAll = rules?.find((r) => r.source === "/:path*");
			const csp = catchAll?.headers.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
			expect(csp).not.toContain("'unsafe-eval'");
			expect(csp).not.toContain("ws:");
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it("disables Next.js image optimization to close /_next/image", () => {
		expect(nextConfig.images).toEqual({ unoptimized: true, maximumDiskCacheSize: 0 });
	});
});
