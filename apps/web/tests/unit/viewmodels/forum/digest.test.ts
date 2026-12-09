import { describe, expect, it } from "vitest";
import { digestLabel } from "@/viewmodels/forum/digest";

describe("digestLabel", () => {
	it("returns 精华 for level 1", () => {
		expect(digestLabel(1)).toBe("精华");
	});

	it("returns 精华 II for level 2", () => {
		expect(digestLabel(2)).toBe("精华 II");
	});

	it("returns 精华 III for level 3", () => {
		expect(digestLabel(3)).toBe("精华 III");
	});

	it("returns empty string for level 0", () => {
		expect(digestLabel(0)).toBe("");
	});

	it("returns empty string for unknown levels", () => {
		expect(digestLabel(5)).toBe("");
	});
});
