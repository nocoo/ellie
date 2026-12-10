// URL path & batch ID extraction helpers
import { errorResponse } from "../middleware/error";

/**
 * Extract the last numeric path segment from a URL.
 * e.g. "/api/admin/forums/42" -> 42
 * Returns null if the segment is non-numeric.
 */
export function parseIdFromPath(request: Request): number | null {
	const url = new URL(request.url);
	const segments = url.pathname.split("/");
	const last = segments[segments.length - 1];
	const id = Number.parseInt(last ?? "", 10);
	return Number.isNaN(id) ? null : id;
}

/**
 * Extract a numeric path segment at a specific position from the end.
 * e.g. parsePathSegment(request, 1) for "/api/admin/threads/42/sticky" -> 42
 */
export function parsePathSegment(request: Request, fromEnd: number): number | null {
	const url = new URL(request.url);
	const segments = url.pathname.split("/");
	const target = segments[segments.length - 1 - fromEnd];
	const id = Number.parseInt(target ?? "", 10);
	return Number.isNaN(id) ? null : id;
}

/**
 * Validate, coerce, and deduplicate a batch `ids` array from a JSON body.
 * Preserves insertion order; returns a 400 error Response on invalid input.
 */
export function parseBatchIds(
	rawIds: unknown,
	maxBatch: number,
	origin?: string,
	itemLabel = "items",
): number[] | Response {
	if (!Array.isArray(rawIds) || rawIds.length === 0) {
		return errorResponse("INVALID_BODY", 400, { message: "ids must be a non-empty array" }, origin);
	}
	if (rawIds.length > maxBatch) {
		return errorResponse(
			"BATCH_LIMIT_EXCEEDED",
			400,
			{ message: `Maximum ${maxBatch} ${itemLabel} per batch` },
			origin,
		);
	}

	const seen = new Set<number>();
	const numericIds: number[] = [];
	for (const raw of rawIds) {
		const n = Number(raw);
		if (Number.isNaN(n) || seen.has(n)) continue;
		seen.add(n);
		numericIds.push(n);
	}
	if (numericIds.length === 0) {
		return errorResponse(
			"INVALID_BODY",
			400,
			{ message: "ids must contain valid numbers" },
			origin,
		);
	}
	return numericIds;
}
