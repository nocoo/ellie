import type { NextConfig } from "next";

function buildAdminCsp(): string {
	const isDev = process.env.NODE_ENV !== "production";
	const scriptSrc = ["'self'", "'unsafe-inline'", ...(isDev ? ["'unsafe-eval'"] : [])];
	const connectSrc = ["'self'", ...(isDev ? ["ws:", "wss:"] : [])];
	return [
		"default-src 'self'",
		`script-src ${scriptSrc.join(" ")}`,
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' https: http: data: blob:",
		"font-src 'self' data:",
		`connect-src ${connectSrc.join(" ")}`,
		"object-src 'none'",
		"base-uri 'self'",
		"frame-ancestors 'none'",
		"form-action 'self' https://accounts.google.com",
	].join("; ");
}

const nextConfig: NextConfig = {
	output: "standalone",
	reactStrictMode: true,
	allowedDevOrigins: ["ellie-admin.dev.hexly.ai"],
	images: {
		unoptimized: true,
		// Prevent ImageOptimizerCache from creating .next/cache on read-only nonroot containers.
		maximumDiskCacheSize: 0,
	},
	async headers() {
		return [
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
					{ key: "Content-Security-Policy", value: buildAdminCsp() },
				],
			},
		];
	},
};

export default nextConfig;
