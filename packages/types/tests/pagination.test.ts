import {
	DEFAULT_PAGE_SIZE,
	decodeGenericCursor,
	encodeGenericCursor,
	MAX_PAGE_SIZE,
} from "@ellie/types";
import { describe, expect, it } from "vitest";

describe("encodeGenericCursor / decodeGenericCursor", () => {
	interface PostCursor {
		position: number;
	}

	interface ThreadCursor {
		sticky: number;
		lastPostAt: number;
		id: number;
	}

	it("exports page size constants", () => {
		expect(DEFAULT_PAGE_SIZE).toBe(20);
		expect(MAX_PAGE_SIZE).toBe(50);
	});

	it("round-trips a PostCursor payload", () => {
		const payload: PostCursor = { position: 42 };
		const encoded = encodeGenericCursor(payload);
		const decoded = decodeGenericCursor<PostCursor>(encoded, (p) => typeof p.position === "number");
		expect(decoded).toEqual(payload);
	});

	it("round-trips a ThreadCursor payload", () => {
		const payload: ThreadCursor = { sticky: 0, lastPostAt: 1234567890, id: 123 };
		const encoded = encodeGenericCursor(payload);
		const decoded = decodeGenericCursor<ThreadCursor>(
			encoded,
			(p) =>
				typeof p.sticky === "number" &&
				typeof p.lastPostAt === "number" &&
				typeof p.id === "number",
		);
		expect(decoded).toEqual(payload);
	});

	it("returns null for invalid base64", () => {
		const decoded = decodeGenericCursor<PostCursor>("!!!", () => true);
		expect(decoded).toBeNull();
	});

	it("returns null when validator rejects", () => {
		const encoded = encodeGenericCursor({ position: "not-a-number" });
		const decoded = decodeGenericCursor<PostCursor>(encoded, (p) => typeof p.position === "number");
		expect(decoded).toBeNull();
	});

	it("returns null for non-object JSON values", () => {
		expect(decodeGenericCursor(btoa("123"), () => true)).toBeNull();
		expect(decodeGenericCursor(btoa('"string"'), () => true)).toBeNull();
		expect(decodeGenericCursor(btoa("null"), () => true)).toBeNull();
	});
});
