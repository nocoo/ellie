import { errorResponse } from "../middleware/error";

export function parseIdFromPath(request: Request): number | null {
	const url = new URL(request.url);
	const segments = url.pathname.split("/");
	const last = segments[segments.length - 1];
	const id = Number.parseInt(last ?? "", 10);
	return Number.isNaN(id) ? null : id;
}

export function parsePathSegment(request: Request, fromEnd: number): number | null {
	const url = new URL(request.url);
	const segments = url.pathname.split("/");
	const target = segments[segments.length - 1 - fromEnd];
	const id = Number.parseInt(target ?? "", 10);
	return Number.isNaN(id) ? null : id;
}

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
