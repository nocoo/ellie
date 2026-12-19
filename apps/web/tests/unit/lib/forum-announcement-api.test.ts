import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiClient } from "@/lib/api-client";
import { setForumAnnouncement } from "@/lib/forum-announcement-api";

let patchSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
	patchSpy = vi.spyOn(apiClient, "patch");
});

afterEach(() => {
	patchSpy.mockRestore();
});

describe("forum-announcement-api", () => {
	it("patches the forum announcement endpoint and unwraps data", async () => {
		const payload = { id: 12, announcement: "<p>Rules</p>" };
		patchSpy.mockResolvedValueOnce({
			data: payload,
			meta: { timestamp: 0, requestId: "req-1" },
		});

		const result = await setForumAnnouncement(12, "<p>Rules</p>");

		expect(patchSpy).toHaveBeenCalledWith("/api/v1/forums/12/announcement", {
			announcement: "<p>Rules</p>",
		});
		expect(result).toEqual(payload);
	});

	it("sends an empty string to clear an announcement", async () => {
		patchSpy.mockResolvedValueOnce({
			data: { id: 5, announcement: "" },
			meta: { timestamp: 0, requestId: "req-2" },
		});

		const result = await setForumAnnouncement(5, "");

		expect(patchSpy).toHaveBeenCalledWith("/api/v1/forums/5/announcement", {
			announcement: "",
		});
		expect(result).toEqual({ id: 5, announcement: "" });
	});

	it("propagates ApiError from apiClient.patch", async () => {
		const err = new ApiError(413, "PAYLOAD_TOO_LARGE", "Announcement too large");
		patchSpy.mockRejectedValueOnce(err);

		await expect(setForumAnnouncement(7, "<p>Too long</p>")).rejects.toBe(err);
	});
});
