import "./_helpers/setup";

import { describe, expect, test } from "bun:test";
import { createTestEnv, workerFetch } from "./_helpers/env";

describe("L2-fast: forums.id = 0 sentinel regression", () => {
	test("homepage, forum list, summaries, and admin forum/stats handle a forums.id = 0 row cleanly", async () => {
		const env = createTestEnv();
		env._sqlite
			.prepare(
				`INSERT INTO forums (id, parent_id, name, description, icon, display_order, threads, posts, type, status, visibility)
				 VALUES (0, 0, 'System Sentinel', '', '', 0, 0, 0, 'group', 1, 'admin'),
				        (1, 0, 'General', '', '', 1, 0, 0, 'forum', 1, 'public')`,
			)
			.run();

		const apiHeaders = { "X-API-Key": env.API_KEY };
		const adminHeaders = { "X-API-Key": env.ADMIN_API_KEY };

		const forumsRes = await workerFetch(env, "/api/v1/forums", { headers: apiHeaders });
		expect(forumsRes.status).toBe(200);
		const forumsBody = (await forumsRes.json()) as { data?: Array<{ id: number }> };
		const ids = (forumsBody.data ?? []).map((row) => row.id);
		expect(ids).toContain(1);
		expect(ids).not.toContain(0);

		const summariesRes = await workerFetch(env, "/api/v1/forums/summaries", {
			headers: apiHeaders,
		});
		expect(summariesRes.status).toBe(200);

		const homeRes = await workerFetch(env, "/api/v1/home/context", {
			method: "POST",
			headers: { ...apiHeaders, "Content-Type": "application/json" },
			body: JSON.stringify({
				cachedBucket: null,
				includeDisplay: true,
				includeStats: true,
				summaryTopicIds: [],
				digestTopicIds: [],
			}),
		});
		expect(homeRes.status).toBe(200);

		const adminForumsRes = await workerFetch(env, "/api/admin/forums", { headers: adminHeaders });
		expect(adminForumsRes.status).toBe(200);

		const adminStatsRes = await workerFetch(env, "/api/admin/stats", { headers: adminHeaders });
		expect(adminStatsRes.status).toBe(200);
	});
});
