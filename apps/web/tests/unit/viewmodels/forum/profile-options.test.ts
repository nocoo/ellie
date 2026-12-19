import { describe, expect, it } from "vitest";
import { CAMPUS_OPTIONS, IDENTITY_OPTIONS } from "@/viewmodels/forum/profile-options";

describe("profile-options", () => {
	it.each([
		["IDENTITY_OPTIONS", IDENTITY_OPTIONS],
		["CAMPUS_OPTIONS", CAMPUS_OPTIONS],
	])("%s starts with an empty placeholder and has unique values", (_name, options) => {
		expect(options[0]?.value).toBe("");
		expect(options[0]?.label.trim().length).toBeGreaterThan(0);

		const values = options.map((option) => option.value);
		expect(new Set(values).size).toBe(values.length);

		for (const option of options.slice(1)) {
			expect(option.value.length).toBeGreaterThan(0);
			expect(option.label).toBe(option.value);
		}
	});

	it("exports the expected identity options", () => {
		expect(IDENTITY_OPTIONS.slice(1).map((o) => o.value)).toEqual([
			"校内人士",
			"已毕业校友",
			"校外人士",
		]);
	});

	it("exports the campus values matching the users table contract", () => {
		expect(CAMPUS_OPTIONS.slice(1).map((o) => o.value)).toEqual([
			"四平路校区",
			"嘉定校区",
			"沪西校区",
			"沪北校区",
			"其他校区",
			"校外人士",
		]);
	});
});
