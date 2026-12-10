import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadPublicStats } from "../../../../src/lib/cache/public-stats-read";
import { refreshDailyStatistics } from "../../../../src/lib/daily-statistics";
import { shanghaiTodayStartUnix } from "../../../../src/lib/shanghaiTime";
import { readingFixture } from "./thread-cache-fixture";

describe("public statistics snapshots", () => {
	let f: ReturnType<typeof readingFixture>;
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-05-30T10:00:00Z"));
		f = readingFixture();
		f.thread(1);
	});
	afterEach(() => {
		f.close();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});
	it("serves the persisted daily snapshot without recounting new posts", async () => {
		f.sqlite.exec("UPDATE settings SET value='120' WHERE key='stats.total_threads'");
		f.post(201, { created_at: shanghaiTodayStartUnix() });
		await refreshDailyStatistics(f.env);
		const before = f.calls.length;
		expect(await loadPublicStats(f.env)).toMatchObject({ totalThreads: 120, todayPosts: 1 });
		f.post(202, { created_at: shanghaiTodayStartUnix() + 1 });
		expect(await loadPublicStats(f.env)).toMatchObject({ totalThreads: 120, todayPosts: 1 });
		expect(f.calls).toHaveLength(before);
	});
	it("returns empty display counts on a cold snapshot without a D1 fallback", async () => {
		f.state.queryError = true;
		expect(await loadPublicStats(f.env)).toMatchObject({ todayPosts: 0, totalThreads: 0 });
		expect(f.calls).toHaveLength(0);
	});
});
