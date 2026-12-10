import { describe, expect, it } from "vitest";
import {
	digestGenKey,
	forumTreeGenKey,
	forumTreeKey,
	postListGenKey,
	threadListGenAllKey,
	threadListGenKey,
	threadMetaGenKey,
	userPublicKey,
} from "../../../../src/lib/cache/keys";

describe("cache/keys", () => {
	it("forumTreeKey embeds bucket and gen", () => {
		expect(forumTreeKey("anon", "abc")).toBe("forum:tree:v2:anon:gabc");
		expect(forumTreeKey("admin", "xyz")).toBe("forum:tree:v2:admin:gxyz");
	});

	it("userPublicKey enumerates viewer bucket", () => {
		expect(userPublicKey(7, "public")).toBe("user:public:v3:7:public");
		expect(userPublicKey(7, "staff")).toBe("user:public:v3:7:staff");
	});

	it("generation key inventory", () => {
		expect(forumTreeGenKey()).toBe("forum:tree:gen");
		expect(threadListGenKey(3)).toBe("thread:list:gen:3");
		expect(threadListGenAllKey()).toBe("thread:list:gen:all");
		expect(threadMetaGenKey(8)).toBe("thread:meta:gen:8");
		expect(postListGenKey(8)).toBe("post:list:gen:8");
		expect(digestGenKey()).toBe("digest:gen");
	});
});
