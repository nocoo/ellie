import { afterEach, describe, expect, it } from "vitest";
import { extractClientIp } from "../src/client-ip";

const originalNodeEnv = process.env.NODE_ENV;
function setNodeEnv(v: string | undefined) {
	(process.env as Record<string, string | undefined>).NODE_ENV = v;
}
function req(headers: Record<string, string>) {
	return new Request("https://example.com/", { headers });
}

afterEach(() => {
	setNodeEnv(originalNodeEnv);
});

describe("extractClientIp", () => {
	it("ignores x-forwarded-client-ip by default (fail-closed for Admin)", () => {
		setNodeEnv("production");
		expect(extractClientIp(req({ "x-forwarded-client-ip": "1.2.3.4" }))).toBe("");
		expect(
			extractClientIp(req({ "x-forwarded-client-ip": "1.2.3.4" }), { allowProxyHeader: true }),
		).toBe("1.2.3.4");
	});

	it("accepts raw Headers bag and prefers CF-Connecting-IP over XFF", () => {
		setNodeEnv("production");
		const h = new Headers({
			"CF-Connecting-IP": " 203.0.113.7 ",
			"X-Forwarded-For": "198.51.100.1",
		});
		expect(extractClientIp(h)).toBe("203.0.113.7");
	});

	it("honors XFF only outside production unless explicitly disabled", () => {
		setNodeEnv("test");
		expect(extractClientIp(req({ "X-Forwarded-For": " 198.51.100.1 , 10.0.0.1 " }))).toBe(
			"198.51.100.1",
		);
		expect(extractClientIp(req({ "X-Forwarded-For": ",,," }))).toBe("");
		expect(
			extractClientIp(req({ "X-Forwarded-For": "198.51.100.1" }), { allowXffInNonProd: false }),
		).toBe("");

		setNodeEnv("production");
		expect(extractClientIp(req({ "X-Forwarded-For": "198.51.100.1" }))).toBe("");
		expect(extractClientIp(req({}))).toBe("");
	});
});
