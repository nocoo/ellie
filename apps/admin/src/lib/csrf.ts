import { isMutatingMethod, validateOriginForAllowed } from "@ellie/shared";

export { isMutatingMethod };

export function getAllowedOrigins(): string[] {
	return [process.env.AUTH_URL, "http://localhost:7032", "http://localhost:3000"].filter(
		Boolean,
	) as string[];
}

export function validateOrigin(request: Request): boolean {
	return validateOriginForAllowed(request, getAllowedOrigins());
}
