import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../src/lib/cache/invalidate", async () => {
	const actual = await vi.importActual<typeof import("../../../src/lib/cache/invalidate")>(
		"../../../src/lib/cache/invalidate",
	);
	const bumpThreadListGen = vi.fn(async () => "g1");
	const bumpThreadListGenAll = vi.fn(async () => "g1");
	const bumpDigestGen = vi.fn(async () => "g1");
	return {
		...actual,
		bumpThreadListGen,
		bumpThreadListGenAll,
		bumpDigestGen,
		bumpThreadMetaGen: vi.fn(async () => "g1"),
		invalidateThreadReading: vi.fn(actual.invalidateThreadReading),

		invalidateForumVolatileV2: vi.fn(async (_e: unknown, fid: number) => {
			await bumpThreadListGen(_e, fid);
		}),
		invalidateThreadListForForums: vi.fn(async (_e: unknown, fids: readonly number[]) => {
			const unique = Array.from(new Set(fids));
			await Promise.all(unique.map((id) => bumpThreadListGen(_e, id)));
		}),
		invalidateUserCaches: vi.fn(async () => {}),
	};
});

import { recalcThreads as adminRecalcThreads } from "../../../src/handlers/admin/statistics";
import { update as adminThreadUpdate } from "../../../src/handlers/admin/thread";
import { setClose, setDigest, setHighlight, setSticky } from "../../../src/handlers/moderation";
import {
	bumpDigestGen,
	bumpThreadListGen,
	bumpThreadListGenAll,
	bumpThreadMetaGen,
	invalidateThreadReading,
} from "../../../src/lib/cache/invalidate";
import { createAdminRequest, createJwtForRole, createMockDb, makeEnv } from "../../helpers";

const mockThreadList = bumpThreadListGen as ReturnType<typeof vi.fn>;
const mockThreadListAll = bumpThreadListGenAll as ReturnType<typeof vi.fn>;
const mockDigest = bumpDigestGen as ReturnType<typeof vi.fn>;
const mockThreadMeta = vi.mocked(bumpThreadMetaGen);
const mockThreadReading = vi.mocked(invalidateThreadReading);

async function modToken(role: number, userId = 1): Promise<string> {
	return createJwtForRole(role, userId);
}

function modAuthRow(role = 1) {
	return {
		"SELECT role, status, email_verified_at FROM users WHERE id": {
			role,
			status: 0,
			email_verified_at: 1700000000,
		},
		"SELECT id, username, role, status FROM users": {
			id: 1,
			username: "admin",
			role,
			status: 0,
		},
		"SELECT id, moderators, moderator_ids FROM forums": {
			id: 1,
			moderators: "",
			moderator_ids: "",
		},
		"SELECT id, forum_id, author_id FROM threads WHERE id": {
			id: 1,
			forum_id: 7,
			author_id: 99,
		},
		"SELECT sticky, digest FROM threads WHERE id": { sticky: 0, digest: 0 },
	};
}

beforeEach(() => {
	vi.clearAllMocks();
});

describe("moderation thread entity and membership invalidation", () => {
	it("setSticky level=global bumps per-forum AND thread:list:gen:all (cross-forum fan-out)", async () => {
		const token = await modToken(1);
		const { db } = createMockDb({ firstResults: modAuthRow(1) });
		const env = makeEnv({ DB: db });
		const req = new Request("https://api.example.com/api/v1/moderation/threads/1/sticky", {
			method: "PATCH",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({ level: "global" }),
		});
		const res = await setSticky(req, env);
		expect(res.status).toBe(200);
		expect(mockThreadList).toHaveBeenCalledWith(expect.anything(), 7);
		expect(mockThreadListAll).toHaveBeenCalled();
		expect(mockDigest).not.toHaveBeenCalled();
	});

	it("setSticky level=forum bumps ONLY per-forum gen (no all-gen fan-out)", async () => {
		const token = await modToken(1);
		const { db } = createMockDb({ firstResults: modAuthRow(1) });
		const env = makeEnv({ DB: db });
		const req = new Request("https://api.example.com/api/v1/moderation/threads/1/sticky", {
			method: "PATCH",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({ level: "forum" }),
		});
		const res = await setSticky(req, env);
		expect(res.status).toBe(200);
		expect(mockThreadList).toHaveBeenCalledWith(expect.anything(), 7);
		expect(mockThreadListAll).not.toHaveBeenCalled();
		expect(mockDigest).not.toHaveBeenCalled();
	});

	it("setSticky from global → none demotes and bumps all-gen (un-globalize)", async () => {
		const token = await modToken(1);
		const auth = modAuthRow(1);
		const { db } = createMockDb({
			firstResults: {
				...auth,
				"SELECT sticky, digest FROM threads WHERE id": { sticky: 2, digest: 0 },
			},
		});
		const env = makeEnv({ DB: db });
		const req = new Request("https://api.example.com/api/v1/moderation/threads/1/sticky", {
			method: "PATCH",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({ level: "none" }),
		});
		const res = await setSticky(req, env);
		expect(res.status).toBe(200);
		expect(mockThreadList).toHaveBeenCalledWith(expect.anything(), 7);
		expect(mockThreadListAll).toHaveBeenCalled();
	});

	it("setSticky level=global demotes existing global to forum-pinned and fans out", async () => {
		const token = await modToken(1);
		const auth = modAuthRow(1);
		const { db, calls } = createMockDb({
			firstResults: auth,
			allResults: {
				"SELECT id, forum_id FROM threads WHERE sticky": [{ id: 999, forum_id: 8 }],
			},
		});
		const env = makeEnv({ DB: db });
		const req = new Request("https://api.example.com/api/v1/moderation/threads/1/sticky", {
			method: "PATCH",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({ level: "global" }),
		});
		const res = await setSticky(req, env);
		expect(res.status).toBe(200);
		const demote = calls.find(
			(c) =>
				typeof c.sql === "string" &&
				c.sql.includes("UPDATE threads SET sticky = 1") &&
				c.sql.includes("WHERE sticky = 2"),
		);
		expect(demote).toBeTruthy();
		const forumIdsBumped = mockThreadList.mock.calls.map((c) => c[1]);
		expect(forumIdsBumped).toContain(7);
		expect(forumIdsBumped).toContain(8);
		expect(mockThreadListAll).toHaveBeenCalled();
	});

	it("setDigest refreshes the thread entity and digest membership", async () => {
		const token = await modToken(1);
		const { db } = createMockDb({ firstResults: modAuthRow(1) });
		const env = makeEnv({ DB: db });
		const req = new Request("https://api.example.com/api/v1/moderation/threads/1/digest", {
			method: "PATCH",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({ level: 2 }),
		});
		const res = await setDigest(req, env);
		expect(res.status).toBe(200);
		expect(mockThreadMeta).toHaveBeenCalledExactlyOnceWith(env, 1);
		expect(mockThreadList).not.toHaveBeenCalled();
		expect(mockDigest).toHaveBeenCalled();
	});

	it("setClose refreshes the thread entity and preserves membership", async () => {
		const token = await modToken(1);
		const { db } = createMockDb({ firstResults: modAuthRow(1) });
		const env = makeEnv({ DB: db });
		const req = new Request("https://api.example.com/api/v1/moderation/threads/1/close", {
			method: "PATCH",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({ closed: true }),
		});
		const res = await setClose(req, env);
		expect(res.status).toBe(200);
		expect(mockThreadMeta).toHaveBeenCalledExactlyOnceWith(env, 1);
		expect(mockThreadList).not.toHaveBeenCalled();
	});

	it("setHighlight refreshes the thread entity and preserves membership", async () => {
		const token = await modToken(1);
		const { db } = createMockDb({ firstResults: modAuthRow(1) });
		const env = makeEnv({ DB: db });
		const req = new Request("https://api.example.com/api/v1/moderation/threads/1/highlight", {
			method: "PATCH",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({ color: "#ff0000", bold: true }),
		});
		const res = await setHighlight(req, env);
		expect(res.status).toBe(200);
		expect(mockThreadMeta).toHaveBeenCalledExactlyOnceWith(env, 1);
		expect(mockThreadList).not.toHaveBeenCalled();
	});
});

describe("admin thread update digest tracking", () => {
	function adminAuthRow() {
		return {
			"SELECT role, status, email_verified_at FROM users WHERE id": {
				role: 1,
				status: 0,
				email_verified_at: 1700000000,
			},
			"SELECT id, username, role, status FROM users": {
				id: 1,
				username: "admin",
				role: 1,
				status: 0,
			},
		};
	}

	it("digest update refreshes the thread entity and digest membership", async () => {
		const { db } = createMockDb({
			firstResults: {
				...adminAuthRow(),
				"SELECT * FROM threads WHERE id": {
					id: 11,
					forum_id: 5,
					replies: 0,
					sticky: 0,
					digest: 0,
					closed: 0,
					highlight: 0,
					subject: "x",
				},
				"SELECT id FROM threads WHERE id": { id: 11 },
			},
		});
		const env = makeEnv({ DB: db });
		const req = createAdminRequest("PATCH", "/api/admin/threads/11", { digest: 2 });
		const res = await adminThreadUpdate(req, env);
		expect(res.status).toBe(200);
		expect(mockThreadReading).toHaveBeenCalledExactlyOnceWith(env, [11]);
		expect(mockThreadList).not.toHaveBeenCalled();
		expect(mockDigest).toHaveBeenCalled();
	});

	it("subject update refreshes the thread entity, preserving membership", async () => {
		const { db } = createMockDb({
			firstResults: {
				...adminAuthRow(),
				"SELECT * FROM threads WHERE id": {
					id: 11,
					forum_id: 5,
					replies: 0,
					sticky: 0,
					digest: 0,
					closed: 0,
					highlight: 0,
					subject: "x",
				},
				"SELECT id FROM threads WHERE id": { id: 11 },
			},
		});
		const env = makeEnv({ DB: db });
		const req = createAdminRequest("PATCH", "/api/admin/threads/11", { subject: "new" });
		const res = await adminThreadUpdate(req, env);
		expect(res.status).toBe(200);
		expect(mockThreadReading).toHaveBeenCalledExactlyOnceWith(env, [11]);
		expect(mockThreadList).not.toHaveBeenCalled();
		expect(mockDigest).not.toHaveBeenCalled();
	});

	it("update with sticky-only change bumps per-forum thread-list, NOT digest", async () => {
		const { db } = createMockDb({
			firstResults: {
				...adminAuthRow(),
				"SELECT * FROM threads WHERE id": {
					id: 11,
					forum_id: 5,
					replies: 0,
					sticky: 0,
					digest: 0,
					closed: 0,
					highlight: 0,
					subject: "x",
				},
				"SELECT id FROM threads WHERE id": { id: 11 },
			},
		});
		const env = makeEnv({ DB: db });
		const req = createAdminRequest("PATCH", "/api/admin/threads/11", { sticky: 1 });
		const res = await adminThreadUpdate(req, env);
		expect(res.status).toBe(200);
		expect(mockThreadList).toHaveBeenCalledWith(expect.anything(), 5);
		expect(mockDigest).not.toHaveBeenCalled();
		expect(mockThreadListAll).not.toHaveBeenCalled();
	});

	it("update promote-to-global bumps per-forum AND thread:list:gen:all, demotes existing global", async () => {
		const { db, calls } = createMockDb({
			firstResults: {
				...adminAuthRow(),
				"SELECT * FROM threads WHERE id": {
					id: 11,
					forum_id: 5,
					replies: 0,
					sticky: 0,
					digest: 0,
					closed: 0,
					highlight: 0,
					subject: "x",
				},
				"SELECT id FROM threads WHERE id": { id: 11 },
			},
			allResults: {
				"SELECT id, forum_id FROM threads WHERE sticky": [{ id: 999, forum_id: 8 }],
			},
		});
		const env = makeEnv({ DB: db });
		const req = createAdminRequest("PATCH", "/api/admin/threads/11", { sticky: 2 });
		const res = await adminThreadUpdate(req, env);
		expect(res.status).toBe(200);
		const demote = calls.find(
			(c) =>
				typeof c.sql === "string" &&
				c.sql.includes("UPDATE threads SET sticky = 1") &&
				c.sql.includes("WHERE sticky = 2"),
		);
		expect(demote).toBeTruthy();
		expect(mockThreadList).toHaveBeenCalledWith(expect.anything(), 5);
		expect(mockThreadList).toHaveBeenCalledWith(expect.anything(), 8);
		expect(mockThreadListAll).toHaveBeenCalled();
	});

	it("update demote-from-global bumps per-forum AND thread:list:gen:all", async () => {
		const { db } = createMockDb({
			firstResults: {
				...adminAuthRow(),
				"SELECT * FROM threads WHERE id": {
					id: 11,
					forum_id: 5,
					replies: 0,
					sticky: 2,
					digest: 0,
					closed: 0,
					highlight: 0,
					subject: "x",
				},
				"SELECT id FROM threads WHERE id": { id: 11 },
			},
		});
		const env = makeEnv({ DB: db });
		const req = createAdminRequest("PATCH", "/api/admin/threads/11", { sticky: 0 });
		const res = await adminThreadUpdate(req, env);
		expect(res.status).toBe(200);
		expect(mockThreadList).toHaveBeenCalledWith(expect.anything(), 5);
		expect(mockThreadListAll).toHaveBeenCalled();
	});
});

describe("admin statistics recalc-threads gen invalidation", () => {
	function adminAuthRow() {
		return {
			"SELECT role, status, email_verified_at FROM users WHERE id": {
				role: 1,
				status: 0,
				email_verified_at: 1700000000,
			},
			"SELECT id, username, role, status FROM users": {
				id: 1,
				username: "admin",
				role: 1,
				status: 0,
			},
		};
	}

	it("recalc-threads with confirmed updates bumps thread:list:gen:all on done", async () => {
		const { db } = createMockDb({
			firstResults: {
				...adminAuthRow(),
				"SELECT COUNT(*) as cnt FROM threads": { cnt: 1 },
			},
			allResults: {
				"FROM threads WHERE id >": [
					{ id: 11, created_at: 100, author_name: "alice", author_id: 10, anonymous_author: 0 },
				],
			},
		});
		const env = makeEnv({ DB: db });
		await adminRecalcThreads(
			createAdminRequest("POST", "/api/admin/statistics/recalc-threads", {}),
			env,
		);
		const res = await adminRecalcThreads(
			createAdminRequest("POST", "/api/admin/statistics/recalc-threads", {}),
			env,
		);
		expect(res.status).toBe(200);
		expect((await res.json()).data).toMatchObject({ status: "done", updated: 1 });
		expect(mockThreadReading).toHaveBeenCalledExactlyOnceWith(env, [11]);
		expect(mockThreadListAll).toHaveBeenCalled();
		expect(mockThreadList).not.toHaveBeenCalled();
	});

	it("recalc-threads with confirmed scoped updates bumps the forum gen on done", async () => {
		const { db } = createMockDb({
			firstResults: {
				...adminAuthRow(),
				"SELECT COUNT(*) as cnt FROM threads WHERE forum_id": { cnt: 1 },
			},
			allResults: {
				"FROM threads WHERE forum_id = ? AND id >": [
					{ id: 11, created_at: 100, author_name: "alice", author_id: 10, anonymous_author: 0 },
				],
			},
		});
		const env = makeEnv({ DB: db });
		await adminRecalcThreads(
			createAdminRequest("POST", "/api/admin/statistics/recalc-threads", { forumId: 42 }),
			env,
		);
		const res = await adminRecalcThreads(
			createAdminRequest("POST", "/api/admin/statistics/recalc-threads", { forumId: 42 }),
			env,
		);
		expect(res.status).toBe(200);
		expect((await res.json()).data).toMatchObject({ status: "done", updated: 1 });
		expect(mockThreadReading).toHaveBeenCalledExactlyOnceWith(env, [11]);
		expect(mockThreadList).toHaveBeenCalledWith(expect.anything(), 42);
		expect(mockThreadListAll).not.toHaveBeenCalled();
	});
});
