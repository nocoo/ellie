import { describe, expect, it } from "vitest";
import { isMutatingMethod, validateOriginForAllowed } from "../src/csrf";

describe("csrf", () => {
	const allowed = ["https://bbs.tongji.net", "http://localhost:7031", "not-a-url"];

	it("matches exact origin from Origin or Referer and rejects prefix spoofing", () => {
		expect(
			validateOriginForAllowed(
				new Request("https://bbs.tongji.net/api/v1/posts", {
					headers: { Origin: "https://bbs.tongji.net" },
				}),
				allowed,
			),
		).toBe(true);
		expect(
			validateOriginForAllowed(
				new Request("https://bbs.tongji.net/api/v1/posts", {
					headers: { Referer: "https://bbs.tongji.net/threads/1" },
				}),
				allowed,
			),
		).toBe(true);
		expect(
			validateOriginForAllowed(
				new Request("https://bbs.tongji.net/api/v1/posts", {
					headers: { Origin: "https://bbs.tongji.net.evil.com" },
				}),
				allowed,
			),
		).toBe(false);
		expect(
			validateOriginForAllowed(
				new Request("https://bbs.tongji.net/api/v1/posts", {
					headers: { Origin: "invalid-url" },
				}),
				allowed,
			),
		).toBe(false);
		expect(
			validateOriginForAllowed(new Request("https://bbs.tongji.net/api/v1/posts"), allowed),
		).toBe(false);
	});

	it("classifies mutating methods", () => {
		expect(isMutatingMethod("GET")).toBe(false);
		expect(isMutatingMethod("HEAD")).toBe(false);
		expect(isMutatingMethod("POST")).toBe(true);
		expect(isMutatingMethod("PATCH")).toBe(true);
		expect(isMutatingMethod("DELETE")).toBe(true);
	});
});
