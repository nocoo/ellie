import { describe, expect, it } from "vitest";
import { isImeComposing } from "../src/keyboard";

describe("isImeComposing", () => {
	it("returns true when isComposing is true", () => {
		expect(isImeComposing({ isComposing: true, keyCode: 13 })).toBe(true);
	});

	it("returns true when keyCode is 229 (Safari/WebKit IME composition sentinel)", () => {
		expect(isImeComposing({ isComposing: false, keyCode: 229 })).toBe(true);
	});

	it("returns false for normal key events", () => {
		expect(isImeComposing({ isComposing: false, keyCode: 13 })).toBe(false);
	});

	it("returns false when fields are omitted", () => {
		expect(isImeComposing({})).toBe(false);
	});
});
