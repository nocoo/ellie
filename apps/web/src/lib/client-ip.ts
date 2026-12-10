import {
	type ExtractClientIpOptions,
	extractClientIp as extractSharedClientIp,
	type ReadOnlyHeaders,
} from "@ellie/shared";

export type { ExtractClientIpOptions, ReadOnlyHeaders };

export function extractClientIp(
	source: { headers: ReadOnlyHeaders } | ReadOnlyHeaders,
	opts: ExtractClientIpOptions = {},
): string {
	return extractSharedClientIp(source, { ...opts, allowProxyHeader: true });
}

export function resolveTrustedClientIp(request: { headers: ReadOnlyHeaders }): string {
	const cf = request.headers.get("cf-connecting-ip");
	if (cf && cf.length > 0) return cf;

	if (process.env.NODE_ENV !== "production") {
		const xff = request.headers.get("x-forwarded-for");
		if (xff) {
			const first = xff.split(",")[0]?.trim();
			if (first) return first;
		}
		const realIp = request.headers.get("x-real-ip");
		if (realIp && realIp.length > 0) return realIp;
	}

	return "";
}
