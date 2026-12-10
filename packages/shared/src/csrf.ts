function extractOrigin(urlStr: string): string | null {
	try {
		return new URL(urlStr).origin;
	} catch {
		return null;
	}
}

export function validateOriginForAllowed(
	request: Request,
	allowedOrigins: readonly string[],
): boolean {
	const raw = request.headers.get("Origin") || request.headers.get("Referer");
	if (!raw) return false;
	const origin = extractOrigin(raw);
	if (!origin) return false;
	return allowedOrigins.some((allowed) => {
		const allowedOrigin = extractOrigin(allowed);
		return allowedOrigin !== null && origin === allowedOrigin;
	});
}

export function isMutatingMethod(method: string): boolean {
	return method !== "GET" && method !== "HEAD";
}
