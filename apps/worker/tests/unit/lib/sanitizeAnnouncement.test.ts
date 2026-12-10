import { describe, expect, it } from "vitest";
import {
	ANNOUNCEMENT_MAX_BYTES,
	prepareAnnouncement,
	sanitizeForumAnnouncement,
} from "../../../src/lib/sanitizeAnnouncement";

describe("sanitizeForumAnnouncement delegation", () => {
	it("delegates to @ellie/shared/safe-rich-html", () => {
		const res = sanitizeForumAnnouncement("<p>ok</p><script>x</script>");
		expect(res.html).toBe("<p>ok</p>");
		expect(res.stats.droppedTags.script).toBe(1);
	});
});

describe("prepareAnnouncement — validation", () => {
	it("INVALID_TYPE for non-string", () => {
		expect(prepareAnnouncement(null)).toEqual({ ok: false, code: "INVALID_TYPE" });
		expect(prepareAnnouncement(undefined)).toEqual({ ok: false, code: "INVALID_TYPE" });
		expect(prepareAnnouncement(123)).toEqual({ ok: false, code: "INVALID_TYPE" });
		expect(prepareAnnouncement({})).toEqual({ ok: false, code: "INVALID_TYPE" });
	});

	it("empty string accepted (clears announcement)", () => {
		const r = prepareAnnouncement("");
		expect(r.ok).toBe(true);
		expect(r.html).toBe("");
	});

	it("TOO_LONG when sanitized output exceeds 4 KiB", () => {
		const huge = "a".repeat(ANNOUNCEMENT_MAX_BYTES + 1);
		expect(prepareAnnouncement(huge)).toEqual(
			expect.objectContaining({ ok: false, code: "TOO_LONG" }),
		);
	});

	it("oversized input that sanitizes back into budget is accepted", () => {
		// 5 KiB of <script> noise sanitizes to empty.
		const noise = `<script>${"x".repeat(5000)}</script>real content`;
		const r = prepareAnnouncement(noise);
		expect(r.ok).toBe(true);
		expect(r.html).toBe("real content");
	});

	it("4 KiB cap enforced on POST-sanitize output, UTF-8 byte length", () => {
		// 1500 chinese chars ~ 4500 bytes UTF-8 — should overflow even though
		// char-count is well under 4096.
		const overflow = "中".repeat(1500);
		expect(prepareAnnouncement(overflow)).toEqual(
			expect.objectContaining({ ok: false, code: "TOO_LONG" }),
		);
	});

	it("returns sanitize stats alongside html on success", () => {
		const r = prepareAnnouncement("<p>hi</p><script>x</script>");
		expect(r.ok).toBe(true);
		expect(r.stats?.droppedTags.script).toBe(1);
	});
});
