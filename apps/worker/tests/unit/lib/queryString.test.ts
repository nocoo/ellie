import { describe, expect, it } from "vitest";
import { getQueryParam } from "../../../src/lib/queryString";

describe("getQueryParam", () => {
	const ref = (url: string, key: string) => new URL(url).searchParams.get(key);

	it.each([
		["https://e.com/?forumId=5&limit=100", "forumId"],
		["https://e.com/?forumId=5&limit=100", "limit"],
		["https://e.com/?forumId=5&limit=100", "cursor"],
		["https://e.com/?forumId=5&limit=100", "page"],
		["https://e.com/?cursor=abc%3D%3D&forumId=2", "cursor"],
		["https://e.com/?cursor=abc%3D%3D&forumId=2", "forumId"],
		["https://e.com/", "limit"],
		["https://e.com/?", "limit"],
		["https://e.com/?xforumId=99&forumId=5", "forumId"],
		["https://e.com/?forumIdx=99&forumId=5", "forumId"],
		["https://e.com/?forumId=1&forumId=2", "forumId"],
		["https://e.com/?q=hello+world", "q"],
	])("matches URLSearchParams.get for %s [%s]", (url, key) => {
		expect(getQueryParam(url, key)).toBe(ref(url, key));
	});

	it("returns null for URL with no query string", () => {
		expect(getQueryParam("https://e.com/api/v1/threads", "forumId")).toBeNull();
	});

	it("decodes percent-encoded values", () => {
		expect(getQueryParam("https://e.com/?cursor=abc%3D%3D", "cursor")).toBe("abc==");
	});

	it.each([
		["https://e.com/?cursor=%", "cursor"],
		["https://e.com/?forumId=%", "forumId"],
		["https://e.com/?cursor=%ZZ", "cursor"],
	])("returns the raw slice for malformed percent encoding %s [%s]", (url, key) => {
		expect(getQueryParam(url, key)).toBe(ref(url, key));
	});

	it("does not throw on partial-valid + trailing-malformed sequences", () => {
		expect(() => getQueryParam("https://e.com/?cursor=%E0%A4%A", "cursor")).not.toThrow();
		expect(getQueryParam("https://e.com/?cursor=%E0%A4%A", "cursor")).toBe("%E0%A4%A");
	});
});
