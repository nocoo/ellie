const DEFAULT_ORIGINS = ["https://ellie.nocoo.cloud", "http://localhost:3000"];

let allowedOrigins: string[] = DEFAULT_ORIGINS;

export function configureAllowedOrigins(envValue?: string): void {
	if (envValue) {
		allowedOrigins = envValue
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean);
	} else {
		allowedOrigins = DEFAULT_ORIGINS;
	}
}

export function corsHeaders(origin?: string): Record<string, string> {
	const headers: Record<string, string> = {
		"Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
		"Access-Control-Allow-Headers": "Content-Type, Authorization, X-API-Key",
		"Access-Control-Max-Age": "86400",
	};

	if (origin && allowedOrigins.includes(origin)) {
		headers["Access-Control-Allow-Origin"] = origin;
	}

	return headers;
}

export function buildJsonHeaders(origin?: string): Record<string, string> {
	if (origin && allowedOrigins.includes(origin)) {
		return {
			"Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
			"Access-Control-Allow-Headers": "Content-Type, Authorization, X-API-Key",
			"Access-Control-Max-Age": "86400",
			"Access-Control-Allow-Origin": origin,
			"Content-Type": "application/json",
		};
	}
	return {
		"Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
		"Access-Control-Allow-Headers": "Content-Type, Authorization, X-API-Key",
		"Access-Control-Max-Age": "86400",
		"Content-Type": "application/json",
	};
}
