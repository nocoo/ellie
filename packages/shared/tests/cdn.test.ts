import { describe, expect, it } from "vitest";
import {
	FALLBACK_AVATAR_URL,
	getAttachmentThumbUrl,
	getAttachmentUrl,
	getSmileyUrl,
	getStampImageUrl,
	getStaticImageUrl,
	getUserAvatarUrl,
} from "../src/cdn";

describe("cdn helpers", () => {
	it("builds static, stamp, smiley, and avatar URLs", () => {
		expect(getStaticImageUrl("logo.png")).toBe("https://t.no.mt/static/image/common/logo.png");
		expect(getStampImageUrl("001.gif")).toBe("https://t.no.mt/static/image/stamp/001.gif");
		expect(getSmileyUrl("default", "smile.gif")).toBe(
			"https://t.no.mt/static/image/smiley/default/smile.gif",
		);
		expect(getUserAvatarUrl("")).toBe(FALLBACK_AVATAR_URL);
		expect(getUserAvatarUrl("avatars/1.jpg")).toBe("https://t.no.mt/avatars/1.jpg");
		expect(() => getUserAvatarUrl(undefined as unknown as string)).toThrow(TypeError);
	});

	it("sanitizes attachment paths and blocks unsafe schemes or external hosts", () => {
		expect(getAttachmentUrl("")).toBe("https://t.no.mt/");
		expect(getAttachmentUrl("   ")).toBe("https://t.no.mt/");
		expect(getAttachmentUrl("javascript:alert(1)")).toBe("https://t.no.mt/");
		expect(getAttachmentUrl("data:text/html,x")).toBe("https://t.no.mt/");
		expect(getAttachmentUrl("vbscript:x")).toBe("https://t.no.mt/");
		expect(getAttachmentUrl("file:///etc/passwd")).toBe("https://t.no.mt/");
		expect(getAttachmentUrl("https://evil.example/a.png")).toBe("https://t.no.mt/");
		expect(getAttachmentUrl("https://[invalid")).toBe("https://t.no.mt/");
		expect(getAttachmentUrl("https://t.no.mt/forum/a.png")).toBe("https://t.no.mt/forum/a.png");
		expect(getAttachmentUrl("../../forum/a.png")).toBe("https://t.no.mt/forum/a.png");
		expect(getAttachmentUrl("///forum/a.png")).toBe("https://t.no.mt/forum/a.png");
		expect(getAttachmentThumbUrl("forum/a.png")).toBe("https://t.no.mt/forum/a.png.thumb.jpg");
	});
});
