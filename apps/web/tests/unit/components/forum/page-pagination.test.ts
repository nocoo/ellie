import { generatePageNumbers } from "@ellie/shared";
import { describe, expect, it } from "vitest";

describe("generatePageNumbers", () => {
	it("returns all pages when total <= headCount + tailCount + 1", () => {
		expect(generatePageNumbers(1, 8)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
		expect(generatePageNumbers(3, 5)).toEqual([1, 2, 3, 4, 5]);
	});

	it("returns empty for zero or negative total", () => {
		expect(generatePageNumbers(1, 0)).toEqual([]);
		expect(generatePageNumbers(1, -1)).toEqual([]);
	});

	it("returns single page", () => {
		expect(generatePageNumbers(1, 1)).toEqual([1]);
	});

	it("shows head + ellipsis + tail when current is near start", () => {
		const result = generatePageNumbers(1, 50);
		expect(result).toEqual([1, 2, 3, 4, 5, "ellipsis", 48, 49, 50]);
	});

	it("shows head + ellipsis + tail when current is page 3", () => {
		const result = generatePageNumbers(3, 50);
		expect(result).toEqual([1, 2, 3, 4, 5, "ellipsis", 48, 49, 50]);
	});

	it("shows head + ellipsis + window + ellipsis + tail when current is in middle", () => {
		const result = generatePageNumbers(25, 50);
		expect(result).toEqual([1, 2, 3, 4, 5, "ellipsis", 23, 24, 25, 26, 27, "ellipsis", 48, 49, 50]);
	});

	it("shows head + ellipsis + tail when current is near end", () => {
		const result = generatePageNumbers(49, 50);
		expect(result).toEqual([1, 2, 3, 4, 5, "ellipsis", 47, 48, 49, 50]);
	});

	it("merges window with head when current is page 6", () => {
		const result = generatePageNumbers(6, 50);
		expect(result).toEqual([1, 2, 3, 4, 5, 6, 7, 8, "ellipsis", 48, 49, 50]);
	});

	it("merges window with tail when current is page 46", () => {
		const result = generatePageNumbers(46, 50);
		expect(result).toEqual([1, 2, 3, 4, 5, "ellipsis", 44, 45, 46, 47, 48, 49, 50]);
	});

	it("handles exactly 9 pages (threshold)", () => {
		expect(generatePageNumbers(5, 9)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
	});

	it("handles 10 pages with ellipsis", () => {
		const result = generatePageNumbers(1, 10);
		expect(result).toEqual([1, 2, 3, 4, 5, "ellipsis", 8, 9, 10]);
	});
});
