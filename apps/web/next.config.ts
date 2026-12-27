import type { NextConfig } from "next";

function buildWebCsp(): string {
	const isDev = process.env.NODE_ENV !== "production";
	const scriptSrc = [
		"'self'",
		"'unsafe-inline'",
		"'wasm-unsafe-eval'",
		"https://track-collect.nocoo.cloud",
		...(isDev ? ["'unsafe-eval'"] : []),
	];
	const connectSrc = [
		"'self'",
		"https://track-collect.nocoo.cloud",
		"https://cdn.jsdelivr.net/npm/@cap.js/",
		...(isDev ? ["ws:", "wss:"] : []),
	];
	return [
		"default-src 'self'",
		`script-src ${scriptSrc.join(" ")}`,
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' https: http: data: blob:",
		"font-src 'self' data:",
		`connect-src ${connectSrc.join(" ")}`,
		"worker-src 'self' blob:",
		"child-src 'self' blob:",
		"object-src 'none'",
		"base-uri 'self'",
		"frame-ancestors 'none'",
		"form-action 'self'",
	].join("; ");
}

const nextConfig: NextConfig = {
	output: "standalone",
	// Keep prefetch headers visible to proxy before Next hides them from RSC.
	skipProxyUrlNormalize: true,
	allowedDevOrigins: ["ellie.dev.hexly.ai"],

	images: {
		unoptimized: true,
		// Prevent ImageOptimizerCache from creating .next/cache on read-only nonroot containers.
		maximumDiskCacheSize: 0,
	},

	async headers() {
		return [
			{
				source: "/favicon.ico",
				headers: [
					{ key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
					{ key: "Cloudflare-CDN-Cache-Control", value: "public, max-age=3600" },
				],
			},
			{
				source: "/:path*",
				headers: [
					{ key: "X-Frame-Options", value: "DENY" },
					{ key: "X-Content-Type-Options", value: "nosniff" },
					{ key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
					{ key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
					{ key: "Strict-Transport-Security", value: "max-age=31536000" },
					{ key: "Cross-Origin-Opener-Policy", value: "same-origin" },
					{ key: "Cross-Origin-Resource-Policy", value: "same-origin" },
					{ key: "Content-Security-Policy", value: buildWebCsp() },
				],
			},
		];
	},

	// Legacy Discuz URL → canonical 301.
	//
	// HTML / `.php?mod=...` legacy shapes (forum-NNN-N.html,
	// thread-NNN-N-N.html, forum.php?mod=forumdisplay|viewthread, plus
	// query-page canonicalize of /forums/:id?page=N → /forums/:id/N) all
	// live in `src/lib/legacy-url.ts` (`resolveLegacyDiscuzRedirect`)
	// and are dispatched by `proxy.ts` BEFORE auth / analytics. Putting
	// them here would (a) bypass that ordering and (b) make it hard to
	// drop legacy query junk (`extra`, `mobile`, `from`, `fromuid`) —
	// Next `redirects()` is best-suited for whole-URL static rewrites
	// without query trust concerns.
	//
	// The two `*.php?uid=...` redirects below carry NO trust-edge query
	// (just `uid`) and stay here for that reason.
	async redirects() {
		return [
			// space.php?uid=XXX → /users/XXX
			{
				source: "/space.php",
				has: [{ type: "query", key: "uid", value: "(?<uid>\\d+)" }],
				destination: "/users/:uid",
				permanent: true,
			},
			// home.php?mod=space&uid=XXX → /users/XXX
			{
				source: "/home.php",
				has: [
					{ type: "query", key: "mod", value: "space" },
					{ type: "query", key: "uid", value: "(?<uid>\\d+)" },
				],
				destination: "/users/:uid",
				permanent: true,
			},
		];
	},
};

export default nextConfig;
