import { describe, expect, it } from "vitest";
import { parseBatchIds, parseIdFromPath, parsePathSegment } from "../../../src/lib/parseId";

describe("parseIdFromPath", () => {
	it("should extract trailing numeric ID", () => {
		const req = new Request("https://example.com/api/admin/forums/42");
		expect(parseIdFromPath(req)).toBe(42);
	});

	it("should return null for non-numeric last segment", () => {
		const req = new Request("https://example.com/api/admin/forums/abc");
		expect(parseIdFromPath(req)).toBeNull();
	});

	it("should handle large IDs", () => {
		const req = new Request("https://example.com/api/admin/users/999999");
		expect(parseIdFromPath(req)).toBe(999999);
	});

	it("should handle ID of 0", () => {
		const req = new Request("https://example.com/api/admin/forums/0");
		expect(parseIdFromPath(req)).toBe(0);
	});

	it("should return null for empty path segment", () => {
		const req = new Request("https://example.com/");
		expect(parseIdFromPath(req)).toBeNull();
	});

	it("should handle paths with query params", () => {
		const req = new Request("https://example.com/api/admin/forums/42?foo=bar");
		expect(parseIdFromPath(req)).toBe(42);
	});
});

describe("parsePathSegment", () => {
	it("should extract ID from second-to-last segment", () => {
		const req = new Request("https://example.com/api/admin/threads/42/sticky");
		expect(parsePathSegment(req, 1)).toBe(42);
	});

	it("should extract ID from last segment when fromEnd=0", () => {
		const req = new Request("https://example.com/api/admin/forums/42");
		expect(parsePathSegment(req, 0)).toBe(42);
	});

	it("should return null for non-numeric segment", () => {
		const req = new Request("https://example.com/api/admin/threads/abc/sticky");
		expect(parsePathSegment(req, 1)).toBeNull();
	});

	it("should handle deeper paths", () => {
		const req = new Request("https://example.com/api/admin/threads/123/move");
		expect(parsePathSegment(req, 1)).toBe(123);
	});

	it("should return null for out-of-range fromEnd", () => {
		const req = new Request("https://example.com/api/admin/forums/42");
		expect(parsePathSegment(req, 100)).toBeNull();
	});
});

describe("parseBatchIds", () => {
	it("coerces numeric strings, skips NaN, and deduplicates in order", () => {
		expect(parseBatchIds([3, "1", "bad", 3, "2", 1], 10)).toEqual([3, 1, 2]);
	});

	it("returns 400 INVALID_BODY for non-array or empty array", async () => {
		const res1 = parseBatchIds(null, 10);
		expect(res1).toBeInstanceOf(Response);
		expect((res1 as Response).status).toBe(400);
		expect(((await (res1 as Response).json()) as { error: { code: string } }).error.code).toBe(
			"INVALID_BODY",
		);

		const res2 = parseBatchIds([], 10);
		expect(res2).toBeInstanceOf(Response);
		expect((res2 as Response).status).toBe(400);
	});

	it("returns 400 BATCH_LIMIT_EXCEEDED when exceeding maxBatch", async () => {
		const res = parseBatchIds([1, 2, 3], 2, undefined, "threads");
		expect(res).toBeInstanceOf(Response);
		expect((res as Response).status).toBe(400);
		const body = (await (res as Response).json()) as {
			error: { code: string; details: { message: string } };
		};
		expect(body.error.code).toBe("BATCH_LIMIT_EXCEEDED");
		expect(body.error.details.message).toContain("2 threads");
	});

	it("returns 400 INVALID_BODY when no valid numeric IDs remain", async () => {
		const res = parseBatchIds(["a", "b"], 10);
		expect(res).toBeInstanceOf(Response);
		expect((res as Response).status).toBe(400);
	});
});
