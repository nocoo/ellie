export interface ReadOnlyHeaders {
	get(name: string): string | null;
}

export interface ExtractClientIpOptions {
	/**
	 * Trust `x-forwarded-client-ip` set by Next.js `proxy.ts`.
	 * Must remain `false` (the default) for apps without a trusted proxy strip boundary (e.g. Admin).
	 */
	allowProxyHeader?: boolean;
	allowXffInNonProd?: boolean;
}

export function extractClientIp(
	source: { headers: ReadOnlyHeaders } | ReadOnlyHeaders,
	opts: ExtractClientIpOptions = {},
): string {
	const headers: ReadOnlyHeaders =
		"headers" in source &&
		typeof (source as { headers: ReadOnlyHeaders }).headers?.get === "function"
			? (source as { headers: ReadOnlyHeaders }).headers
			: (source as ReadOnlyHeaders);

	if (opts.allowProxyHeader === true) {
		const proxyIp = headers.get("x-forwarded-client-ip")?.trim();
		if (proxyIp) return proxyIp;
	}

	const cf = headers.get("cf-connecting-ip")?.trim();
	if (cf) return cf;

	if (opts.allowXffInNonProd !== false && process.env.NODE_ENV !== "production") {
		const xff = headers.get("x-forwarded-for");
		if (xff) {
			const first = xff.split(",")[0]?.trim();
			if (first) return first;
		}
	}

	return "";
}
