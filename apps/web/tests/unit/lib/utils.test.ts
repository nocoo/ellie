import { describe, expect, test } from "vitest";
import { cn } from "@/lib/utils";

describe("cn", () => {
	test("merges class names", () => {
		expect(cn("foo", "bar")).toBe("foo bar");
	});

	test("handles conditional classes", () => {
		expect(cn("base", false && "hidden", "extra")).toBe("base extra");
	});

	test("merges tailwind conflicting classes (last wins)", () => {
		expect(cn("px-2", "px-4")).toBe("px-4");
	});

	test("handles empty input", () => {
		expect(cn()).toBe("");
	});

	test("handles undefined and null", () => {
		expect(cn("foo", undefined, null, "bar")).toBe("foo bar");
	});

	test("preserves Basalt font-size tokens alongside Basalt text colors", () => {
		expect(
			cn(
				"shrink-0 whitespace-nowrap tabular-nums",
				"block truncate pl-6 text-basalt-xs leading-4 text-basalt-muted-foreground",
			),
		).toBe(
			"shrink-0 tabular-nums block truncate pl-6 text-basalt-xs leading-4 text-basalt-muted-foreground",
		);
		expect(cn("text-sm", "text-basalt-xs")).toBe("text-basalt-xs");
		expect(cn("leading-4", "text-basalt-xs")).toBe("leading-4 text-basalt-xs");
	});

	test("merges Basalt radius, shadow, spacing, leading, and font tokens", () => {
		expect(cn("rounded-full", "rounded-basalt-xs", "rounded-basalt-sm")).toBe("rounded-basalt-sm");
		expect(cn("shadow-sm", "shadow-basalt-control")).toBe("shadow-basalt-control");
		expect(cn("px-4", "px-basalt-space-lg")).toBe("px-basalt-space-lg");
		expect(cn("leading-4", "leading-basalt-body")).toBe("leading-basalt-body");
		expect(cn("font-sans", "font-basalt-mono")).toBe("font-basalt-mono");
	});
});
