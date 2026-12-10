import type { Forum } from "@ellie/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { list as listForums } from "../../../../src/handlers/admin/forum";
import { createAdminRequest } from "../../../helpers";
import { readingFixture } from "./thread-cache-fixture";

let f: ReturnType<typeof readingFixture>;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(1_700_000_000_000);
	f = readingFixture();
});

afterEach(() => {
	expect(f.calls.every((call) => call.params.length <= 100)).toBe(true);
	f.close();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

async function loadPlaceholder(forumId = 0): Promise<Forum[]> {
	f.insert("forums", {
		id: forumId,
		name: `[已删除版块${forumId}]`,
		status: -1,
		threads: 1,
		posts: 1,
		last_thread_id: 1,
		last_post_at: 1,
		last_poster: "bob",
		last_poster_id: 20,
		last_thread_subject: "Thread 1",
	});
	f.thread(1, { forum_id: forumId });
	f.post(1, { forum_id: forumId });
	const response = await listForums(createAdminRequest("GET", "/api/admin/forums"), f.env);
	expect(response.status).toBe(200);
	return ((await response.json()) as { data: Forum[] }).data;
}

describe("Admin forum DTOs preserve historical import records", () => {
	it.each([0, 404])(
		"lists a deleted-forum placeholder with id=%s directly from D1",
		async (forumId) => {
			const items = await loadPlaceholder(forumId);
			const expected = {
				id: forumId,
				parentId: 0,
				name: `[已删除版块${forumId}]`,
				description: "",
				announcement: "",
				icon: "",
				displayOrder: 0,
				threads: 1,
				posts: 1,
				type: "forum",
				status: -1,
				visibility: "public",
				moderators: "",
				moderatorList: [],
				todayThreads: 0,
				lastThreadId: 1,
				lastPostAt: 1,
				lastPoster: "bob",
				lastPosterId: 20,
				lastPosterAvatarPath: "bob.jpg",
				lastThreadSubject: "Thread 1",
				threadTypes: { enabled: false, required: false, listable: false, prefix: false },
			};
			expect(items.find((row) => row.id === forumId)).toEqual(expected);
			expect(items).toHaveLength(4);
			expect(f.calls).toHaveLength(2);
			expect(f.calls.every((call) => /^\s*SELECT\b/i.test(call.sql))).toBe(true);
			expect(f.env.KV.get).not.toHaveBeenCalled();
			expect(f.env.KV.put).not.toHaveBeenCalled();
		},
	);
});
