import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

describe("cn", () => {
	it("preserves Basalt font-size tokens alongside Basalt text colors", () => {
		expect(cn("text-basalt-xs", "text-basalt-muted-foreground")).toBe(
			"text-basalt-xs text-basalt-muted-foreground",
		);
		expect(cn("text-sm", "text-basalt-lg")).toBe("text-basalt-lg");
		expect(cn("leading-7", "text-basalt-lg")).toBe("leading-7 text-basalt-lg");
	});

	it("merges Basalt radius, shadow, spacing, leading, and font tokens", () => {
		expect(cn("rounded-md", "rounded-basalt-md")).toBe("rounded-basalt-md");
		expect(cn("shadow-sm", "shadow-basalt-card")).toBe("shadow-basalt-card");
		expect(cn("px-3", "px-basalt-space-lg")).toBe("px-basalt-space-lg");
		expect(cn("leading-5", "leading-basalt-tight")).toBe("leading-basalt-tight");
		expect(cn("font-mono", "font-basalt-sans")).toBe("font-basalt-sans");
	});
});
