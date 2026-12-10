import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { list } from "../../../../src/handlers/admin/announcement";
import { createAdminRequest } from "../../../helpers";
import { readingFixture } from "../../lib/cache/thread-cache-fixture";

let f: ReturnType<typeof readingFixture>;
beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(Date.UTC(2026, 8, 17));
	f = readingFixture();
	const now = Math.floor(Date.now() / 1000);
	for (const [id, forums, start, end, status] of [
		[1, "", null, null, 1],
		[2, "1", null, null, 1],
		[3, "10", null, null, 1],
		[4, "2,1", null, null, 1],
		[5, "1", now + 3600, null, 1],
		[6, "1", null, now, 1],
		[7, "1", null, null, 0],
	] as const) {
		f.insert("announcements", {
			id,
			title: `Announcement ${id}`,
			forum_ids: forums,
			start_at: start,
			end_at: end,
			status,
			author_id: 1,
			created_at: id,
		});
	}
});
afterEach(() => {
	f.close();
	vi.useRealTimers();
});

async function read(query: string) {
	const response = await list(
		createAdminRequest("GET", `/api/admin/announcements?${query}`),
		f.env,
	);
	expect(response.status).toBe(200);
	return response.json<{ data: { id: number; title: string }[]; meta: { total: number } }>();
}

describe("admin announcement list filtering", () => {
	it("normalizes equivalent filters and reads fresh D1 rows without KV", async () => {
		expect((await read("active=true&forumId=1&limit=2")).data.map((row) => row.id)).toEqual([4, 2]);
		expect(f.calls).toHaveLength(2);
		f.sqlite.exec("UPDATE announcements SET title = 'Changed' WHERE id = 4");
		expect((await read("page=1&limit=2&forumId=01&active=1")).data[0].title).toBe("Changed");
		expect(f.env.KV.get).not.toHaveBeenCalled();
		expect(f.env.KV.put).not.toHaveBeenCalled();
	});
	it.each([
		["active=true&forumId=1&page=2&limit=2", [1], 3],
		["active=true&forumId=10", [3, 1], 2],
		["status=0&forumId=1", [7], 1],
		["status=0&active=true", [], 0],
	] as const)("keeps the %s query combination accurate", async (query, ids, total) => {
		const response = await read(query);
		expect(response.data.map((row) => row.id)).toEqual(ids);
		expect(response.meta.total).toBe(total);
	});
	it("propagates a failed SELECT instead of returning an empty list", async () => {
		f.state.queryError = true;
		await expect(read("active=true&forumId=1")).rejects.toThrow("could not be loaded");
		expect(f.values.size).toBe(0);
	});
});
