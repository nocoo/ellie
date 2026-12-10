import { isMutatingMethod, validateOriginForAllowed } from "@ellie/shared";

export { isMutatingMethod };

export function getAllowedOrigins(): string[] {
	return [
		process.env.AUTH_URL,
		process.env.NEXT_PUBLIC_SITE_URL,
		...(process.env.ALLOWED_ORIGINS?.split(",") ?? []),
		"http://localhost:7031",
		"http://localhost:27031",
		"http://localhost:3000",
	].filter(Boolean) as string[];
}

export function validateOrigin(request: Request): boolean {
	return validateOriginForAllowed(request, getAllowedOrigins());
}
