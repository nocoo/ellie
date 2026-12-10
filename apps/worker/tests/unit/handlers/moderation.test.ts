import { describe, expect, it, vi } from "vitest";
import {
	banUser,
	deletePost,
	deleteThread,
	editPost,
	getUserIpRecords,
	getUserStatus,
	moveThread,
	muteUser,
	nukeUser,
	setClose,
	setDigest,
	setHighlight,
	setSticky,
	unbanUser,
	unmuteUser,
} from "../../../src/handlers/moderation";
import { createJwt } from "../../../src/lib/jwt";
import { createMockDb, makeEnv, TEST_JWT_SECRET } from "../../helpers";

const makeModToken = (role: number, userId = 1) =>
	createJwt({ userId, role, exp: Math.floor(Date.now() / 1000) + 3600 }, TEST_JWT_SECRET);

function modReq(method: string, path: string, token?: string, body?: unknown): Request {
	const headers: Record<string, string> = {};
	if (token) headers.Authorization = `Bearer ${token}`;
	if (body !== undefined) headers["Content-Type"] = "application/json";
	return new Request(`https://api.example.com${path}`, {
		method,
		headers,
		...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
	});
}

const mockAuthUser = (role = 1, status = 0, email_verified_at = 1700000000) => ({
	"SELECT role, status, email_verified_at FROM users WHERE id": {
		role,
		status,
		email_verified_at,
	},
});

const mockUser = (userId = 1, role = 1, username = "admin") => ({
	...mockAuthUser(role),
	"SELECT id, username, role, status FROM users": { id: userId, username, role, status: 0 },
});

const mockForum = (forumId = 1, moderators = "") => ({
	"SELECT id, moderators, moderator_ids FROM forums": {
		id: forumId,
		moderators,
		moderator_ids: "",
	},
});

const mockThread = (threadId = 1, forumId = 1, authorId = 10) => ({
	"SELECT id, forum_id, author_id FROM threads": {
		id: threadId,
		forum_id: forumId,
		author_id: authorId,
	},
});

const mockTargetUser = (role = 0, status = 0, username = "target") => ({
	"SELECT id, username, status, role FROM users": { id: 10, username, status, role },
});

const THREAD_SQL = "SELECT id, forum_id, author_id, replies, digest, sticky FROM threads";
const MOVE_THREAD_SQL = "SELECT id, forum_id, replies, sticky, digest FROM threads";
const POST_DEL_SQL = "SELECT id, thread_id, forum_id, author_id, is_first FROM posts";
const POST_EDIT_SQL = "SELECT id, author_id, forum_id, thread_id, is_first FROM posts";

describe("moderation auth, validation, not-found, and permission matrix", () => {
	it.each([
		["setSticky", setSticky, "PATCH", "/api/v1/moderation/threads/1/sticky"],
		["setHighlight", setHighlight, "PATCH", "/api/v1/moderation/threads/1/highlight"],
		["deleteThread", deleteThread, "DELETE", "/api/v1/moderation/threads/1"],
		["deletePost", deletePost, "DELETE", "/api/v1/moderation/posts/1"],
		["editPost", editPost, "PATCH", "/api/v1/moderation/posts/1"],
		["getUserIpRecords", getUserIpRecords, "GET", "/api/v1/moderation/users/10/ip-records"],
	])("%s returns 401 without auth", async (_n, handler, method, path) => {
		const res = await handler(modReq(method, path), makeEnv());
		expect(res.status).toBe(401);
	});

	it.each([
		["setSticky", setSticky, "PATCH", "/api/v1/moderation/threads/1/sticky", { level: "forum" }],
		["setDigest", setDigest, "PATCH", "/api/v1/moderation/threads/1/digest", { level: 1 }],
		["setClose", setClose, "PATCH", "/api/v1/moderation/threads/1/close", { closed: true }],
		["moveThread", moveThread, "PATCH", "/api/v1/moderation/threads/1/move", { targetForumId: 2 }],
		["deletePost", deletePost, "DELETE", "/api/v1/moderation/posts/1", undefined],
		["editPost", editPost, "PATCH", "/api/v1/moderation/posts/1", { content: "x" }],
		["muteUser", muteUser, "POST", "/api/v1/moderation/users/10/mute", undefined],
		["unbanUser", unbanUser, "POST", "/api/v1/moderation/users/10/unban", undefined],
	])("%s returns 403 for regular user (role 0)", async (_n, handler, method, path, body) => {
		const token = await makeModToken(0, 5);
		const { db } = createMockDb({ firstResults: { ...mockAuthUser(0) } });
		const res = await handler(modReq(method, path, token, body), makeEnv({ DB: db }));
		expect(res.status).toBe(403);
	});

	it.each([
		["setSticky", setSticky, "PATCH", "/api/v1/moderation/threads/abc/sticky", { level: "forum" }],
		["setDigest", setDigest, "PATCH", "/api/v1/moderation/threads/abc/digest", { level: 1 }],
		["setClose", setClose, "PATCH", "/api/v1/moderation/threads/abc/close", { closed: true }],
		[
			"moveThread",
			moveThread,
			"PATCH",
			"/api/v1/moderation/threads/abc/move",
			{ targetForumId: 2 },
		],
		[
			"setHighlight",
			setHighlight,
			"PATCH",
			"/api/v1/moderation/threads/abc/highlight",
			{ color: "#ff0000" },
		],
		["deleteThread", deleteThread, "DELETE", "/api/v1/moderation/threads/abc", undefined],
		["deletePost", deletePost, "DELETE", "/api/v1/moderation/posts/abc", undefined],
		["editPost", editPost, "PATCH", "/api/v1/moderation/posts/abc", { content: "x" }],
		["getUserStatus", getUserStatus, "GET", "/api/v1/moderation/users/abc/status", undefined],
		[
			"getUserIpRecords",
			getUserIpRecords,
			"GET",
			"/api/v1/moderation/users/abc/ip-records",
			undefined,
		],
		["muteUser", muteUser, "POST", "/api/v1/moderation/users/abc/mute", undefined],
		["unmuteUser", unmuteUser, "POST", "/api/v1/moderation/users/abc/unmute", undefined],
		["banUser", banUser, "POST", "/api/v1/moderation/users/abc/ban", undefined],
		["unbanUser", unbanUser, "POST", "/api/v1/moderation/users/abc/unban", undefined],
		["nukeUser", nukeUser, "POST", "/api/v1/moderation/users/abc/nuke", undefined],
	])("%s returns 400 for invalid ID", async (_n, handler, method, path, body) => {
		const token = await makeModToken(1);
		const { db } = createMockDb({ firstResults: { ...mockAuthUser(1) } });
		const res = await handler(modReq(method, path, token, body), makeEnv({ DB: db }));
		expect(res.status).toBe(400);
	});

	it.each([
		["setSticky", setSticky, "/api/v1/moderation/threads/1/sticky"],
		["setDigest", setDigest, "/api/v1/moderation/threads/1/digest"],
		["setClose", setClose, "/api/v1/moderation/threads/1/close"],
		["moveThread", moveThread, "/api/v1/moderation/threads/1/move"],
		["setHighlight", setHighlight, "/api/v1/moderation/threads/1/highlight"],
		["editPost", editPost, "/api/v1/moderation/posts/1"],
	])("%s returns 400 for invalid JSON body", async (_n, handler, path) => {
		const token = await makeModToken(1);
		const { db } = createMockDb({ firstResults: { ...mockAuthUser(1) } });
		const res = await handler(modReq("PATCH", path, token, "not json"), makeEnv({ DB: db }));
		expect(res.status).toBe(400);
	});

	it.each([
		[
			"setSticky",
			setSticky,
			"PATCH",
			"/api/v1/moderation/threads/999/sticky",
			{ level: "forum" },
			mockAuthUser(1),
		],
		[
			"setDigest",
			setDigest,
			"PATCH",
			"/api/v1/moderation/threads/999/digest",
			{ level: 2 },
			mockAuthUser(1),
		],
		[
			"setClose",
			setClose,
			"PATCH",
			"/api/v1/moderation/threads/999/close",
			{ closed: true },
			mockAuthUser(1),
		],
		[
			"moveThread",
			moveThread,
			"PATCH",
			"/api/v1/moderation/threads/999/move",
			{ targetForumId: 2 },
			mockUser(1, 1, "admin"),
		],
		[
			"setHighlight",
			setHighlight,
			"PATCH",
			"/api/v1/moderation/threads/999/highlight",
			{ color: null },
			mockAuthUser(1),
		],
		[
			"deleteThread",
			deleteThread,
			"DELETE",
			"/api/v1/moderation/threads/999",
			undefined,
			mockAuthUser(1),
		],
		[
			"deletePost",
			deletePost,
			"DELETE",
			"/api/v1/moderation/posts/999",
			undefined,
			mockAuthUser(1),
		],
		[
			"editPost",
			editPost,
			"PATCH",
			"/api/v1/moderation/posts/999",
			{ content: "x" },
			mockAuthUser(1),
		],
		[
			"getUserStatus",
			getUserStatus,
			"GET",
			"/api/v1/moderation/users/999/status",
			undefined,
			mockUser(1, 1, "admin"),
		],
		[
			"getUserIpRecords",
			getUserIpRecords,
			"GET",
			"/api/v1/moderation/users/999/ip-records",
			undefined,
			mockUser(1, 1, "admin"),
		],
		[
			"muteUser",
			muteUser,
			"POST",
			"/api/v1/moderation/users/999/mute",
			undefined,
			mockUser(1, 1, "admin"),
		],
		[
			"unmuteUser",
			unmuteUser,
			"POST",
			"/api/v1/moderation/users/999/unmute",
			undefined,
			mockUser(1, 1, "admin"),
		],
		[
			"banUser",
			banUser,
			"POST",
			"/api/v1/moderation/users/999/ban",
			undefined,
			mockUser(1, 1, "admin"),
		],
		[
			"unbanUser",
			unbanUser,
			"POST",
			"/api/v1/moderation/users/999/unban",
			undefined,
			mockUser(1, 1, "admin"),
		],
		[
			"nukeUser",
			nukeUser,
			"POST",
			"/api/v1/moderation/users/999/nuke",
			undefined,
			mockUser(1, 1, "admin"),
		],
	])(
		"%s returns 404 when target missing",
		async (_n, handler, method, path, body, firstResults) => {
			const token = await makeModToken(1);
			const { db } = createMockDb({ firstResults });
			const res = await handler(modReq(method, path, token, body), makeEnv({ DB: db }));
			expect(res.status).toBe(404);
		},
	);

	it.each([
		[
			"setSticky",
			setSticky,
			"PATCH",
			"/api/v1/moderation/threads/1/sticky",
			{ level: "forum" },
			mockThread(),
		],
		[
			"setDigest",
			setDigest,
			"PATCH",
			"/api/v1/moderation/threads/1/digest",
			{ level: 2 },
			mockThread(),
		],
		[
			"setClose",
			setClose,
			"PATCH",
			"/api/v1/moderation/threads/1/close",
			{ closed: true },
			mockThread(),
		],
		[
			"setHighlight",
			setHighlight,
			"PATCH",
			"/api/v1/moderation/threads/1/highlight",
			{ color: "#ff0000" },
			mockThread(),
		],
		[
			"moveThread",
			moveThread,
			"PATCH",
			"/api/v1/moderation/threads/1/move",
			{ targetForumId: 2 },
			{},
		],
		[
			"deleteThread",
			deleteThread,
			"DELETE",
			"/api/v1/moderation/threads/1",
			undefined,
			{ [THREAD_SQL]: { id: 1, forum_id: 1, author_id: 10, replies: 3 } },
		],
		[
			"deletePost",
			deletePost,
			"DELETE",
			"/api/v1/moderation/posts/5",
			undefined,
			{ [POST_DEL_SQL]: { id: 5, thread_id: 1, forum_id: 1, author_id: 10, is_first: 0 } },
		],
		[
			"editPost",
			editPost,
			"PATCH",
			"/api/v1/moderation/posts/1",
			{ content: "x" },
			{ [POST_EDIT_SQL]: { id: 1, author_id: 10, forum_id: 1, thread_id: 1, is_first: 0 } },
		],
		["getUserStatus", getUserStatus, "GET", "/api/v1/moderation/users/10/status", undefined, {}],
		[
			"getUserIpRecords",
			getUserIpRecords,
			"GET",
			"/api/v1/moderation/users/10/ip-records",
			undefined,
			{},
		],
		["muteUser", muteUser, "POST", "/api/v1/moderation/users/10/mute", undefined, {}],
		["unmuteUser", unmuteUser, "POST", "/api/v1/moderation/users/10/unmute", undefined, {}],
		["banUser", banUser, "POST", "/api/v1/moderation/users/10/ban", undefined, {}],
		["unbanUser", unbanUser, "POST", "/api/v1/moderation/users/10/unban", undefined, {}],
		["nukeUser", nukeUser, "POST", "/api/v1/moderation/users/10/nuke", undefined, {}],
	])(
		"%s returns 500 when permission user/forum lookup fails",
		async (_n, handler, method, path, body, extra) => {
			const token = await makeModToken(1);
			const { db } = createMockDb({ firstResults: { ...mockAuthUser(1), ...extra } });
			const res = await handler(modReq(method, path, token, body), makeEnv({ DB: db }));
			expect(res.status).toBe(500);
		},
	);

	it.each([
		["setSticky", setSticky, "/api/v1/moderation/threads/5/sticky", { level: "global" }],
		["setDigest", setDigest, "/api/v1/moderation/threads/1/digest", { level: 1 }],
		["setClose", setClose, "/api/v1/moderation/threads/1/close", { closed: true }],
		["setHighlight", setHighlight, "/api/v1/moderation/threads/1/highlight", { color: "#ff0000" }],
	])("%s returns 403 for Mod out of scope", async (_n, handler, path, body) => {
		const token = await makeModToken(3, 2);
		const { db } = createMockDb({
			firstResults: {
				...mockThread(5, 1, 10),
				...mockUser(2, 3, "moduser"),
				...mockForum(1, "othermod"),
			},
		});
		const res = await handler(modReq("PATCH", path, token, body), makeEnv({ DB: db }));
		expect(res.status).toBe(403);
	});

	it.each([
		[
			"moveThread",
			moveThread,
			"PATCH",
			"/api/v1/moderation/threads/1/move",
			{ targetForumId: 2 },
			"Only Admin or SuperMod can move threads",
		],
		[
			"muteUser",
			muteUser,
			"POST",
			"/api/v1/moderation/users/10/mute",
			undefined,
			"Only Admin or SuperMod can mute users",
		],
		["unmuteUser", unmuteUser, "POST", "/api/v1/moderation/users/10/unmute", undefined, ""],
		["banUser", banUser, "POST", "/api/v1/moderation/users/10/ban", undefined, ""],
		["nukeUser", nukeUser, "POST", "/api/v1/moderation/users/10/nuke", undefined, ""],
		["getUserStatus", getUserStatus, "GET", "/api/v1/moderation/users/10/status", undefined, ""],
		[
			"getUserIpRecords",
			getUserIpRecords,
			"GET",
			"/api/v1/moderation/users/10/ip-records",
			undefined,
			"",
		],
	])(
		"%s returns 403 for Mod (Admin/SuperMod only)",
		async (_n, handler, method, path, body, expectedMsg) => {
			const token = await makeModToken(3, 2);
			const { db } = createMockDb({ firstResults: { ...mockUser(2, 3, "moduser") } });
			const res = await handler(modReq(method, path, token, body), makeEnv({ DB: db }));
			expect(res.status).toBe(403);
			if (expectedMsg) expect((await res.json()).error.details.message).toBe(expectedMsg);
		},
	);
});

describe("thread moderation handlers", () => {
	it.each(["invalid", "constructor", "__proto__", "toString"])(
		"setSticky rejects invalid level %s",
		async (level) => {
			const token = await makeModToken(1);
			const { db } = createMockDb({ firstResults: { ...mockAuthUser(1) } });
			const res = await setSticky(
				modReq("PATCH", "/api/v1/moderation/threads/1/sticky", token, { level }),
				makeEnv({ DB: db }),
			);
			expect(res.status).toBe(400);
			expect((await res.json()).error.code).toBe("INVALID_BODY");
		},
	);

	it.each([
		["forum", 1, 1, 1, "admin", "", 1],
		["global", 2, 3, 2, "moduser", "moduser,othermod", 5],
		["none", 0, 2, 1, "supermod", "", 1],
	] as const)(
		"setSticky level=%s → %d (role=%d)",
		async (level, expected, role, userId, username, mods, threadId) => {
			const token = await makeModToken(role, userId);
			const { db, calls } = createMockDb({
				firstResults: {
					...mockThread(threadId, 1, 10),
					...mockUser(userId, role, username),
					...mockForum(1, mods),
				},
			});
			const res = await setSticky(
				modReq("PATCH", `/api/v1/moderation/threads/${threadId}/sticky`, token, { level }),
				makeEnv({ DB: db }),
			);
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({ id: threadId, sticky: expected });
			if (expected !== 0) {
				expect(calls.find((c) => c.sql.includes("UPDATE threads SET sticky"))?.params).toEqual([
					expected,
					threadId,
				]);
			}
		},
	);

	it("setDigest validates level and updates for in-scope Mod", async () => {
		const adminToken = await makeModToken(1);
		for (const level of ["high", 5]) {
			const res = await setDigest(
				modReq("PATCH", "/api/v1/moderation/threads/1/digest", adminToken, { level }),
				makeEnv({ DB: createMockDb({ firstResults: { ...mockAuthUser(1) } }).db }),
			);
			expect(res.status).toBe(400);
		}

		const modToken = await makeModToken(3, 2);
		const { db, calls } = createMockDb({
			firstResults: {
				...mockThread(1, 1, 10),
				...mockUser(2, 3, "moduser"),
				...mockForum(1, "moduser"),
			},
		});
		const res = await setDigest(
			modReq("PATCH", "/api/v1/moderation/threads/1/digest", modToken, { level: 2 }),
			makeEnv({ DB: db }),
		);
		expect(res.status).toBe(200);
		expect((await res.json()).data.digest).toBe(2);
		expect(calls.find((c) => c.sql.includes("UPDATE threads SET digest"))?.params).toEqual([2, 1]);
	});

	it("setClose validates boolean and closes/reopens threads", async () => {
		const token = await makeModToken(1);
		const bad = await setClose(
			modReq("PATCH", "/api/v1/moderation/threads/1/close", token, { closed: 1 }),
			makeEnv({ DB: createMockDb({ firstResults: { ...mockAuthUser(1) } }).db }),
		);
		expect(bad.status).toBe(400);

		for (const [closed, expected, role] of [
			[true, 1, 2],
			[false, 0, 1],
		] as const) {
			const t = await makeModToken(role);
			const { db, calls } = createMockDb({
				firstResults: { ...mockThread(3, 1, 10), ...mockUser(1, role), ...mockForum(1, "") },
			});
			const res = await setClose(
				modReq("PATCH", "/api/v1/moderation/threads/3/close", t, { closed }),
				makeEnv({ DB: db }),
			);
			expect(res.status).toBe(200);
			expect((await res.json()).data.closed).toBe(expected);
			expect(calls.find((c) => c.sql.includes("UPDATE threads SET closed"))?.params).toEqual([
				expected,
				3,
			]);
		}
	});

	it("setHighlight validates colors and encodes hex + style bitmasks", async () => {
		const token = await makeModToken(1);
		for (const color of ["red", "#ffff"]) {
			const res = await setHighlight(
				modReq("PATCH", "/api/v1/moderation/threads/1/highlight", token, { color }),
				makeEnv({ DB: createMockDb({ firstResults: { ...mockAuthUser(1) } }).db }),
			);
			expect(res.status).toBe(400);
			expect((await res.json()).error.code).toBe("INVALID_BODY");
		}

		for (const [body, expected] of [
			[{ color: "#ff0000", bold: true, italic: false, underline: false }, 0xff0000 | (1 << 24)],
			[{ color: "#f00" }, 0xff0000],
			[{ color: null }, 0],
			[{}, 0],
			[{ color: "#000001", bold: false, italic: true, underline: true }, 1 | (1 << 25) | (1 << 26)],
		] as const) {
			const { db } = createMockDb({
				firstResults: { ...mockThread(), ...mockUser(), ...mockForum() },
			});
			const res = await setHighlight(
				modReq("PATCH", "/api/v1/moderation/threads/1/highlight", token, body),
				makeEnv({ DB: db }),
			);
			expect(res.status).toBe(200);
			expect((await res.json()).data.highlight).toBe(expected);
		}
	});

	it("moveThread validates targetForumId, handles no-op/missing forum, and moves with recommended cleanup", async () => {
		const token = await makeModToken(1);
		for (const targetForumId of ["abc", -1]) {
			const res = await moveThread(
				modReq("PATCH", "/api/v1/moderation/threads/1/move", token, { targetForumId }),
				makeEnv({ DB: createMockDb({ firstResults: { ...mockAuthUser(1) } }).db }),
			);
			expect(res.status).toBe(400);
		}

		const sameForum = await moveThread(
			modReq("PATCH", "/api/v1/moderation/threads/1/move", token, { targetForumId: 2 }),
			makeEnv({
				DB: createMockDb({
					firstResults: { ...mockUser(), [MOVE_THREAD_SQL]: { id: 1, forum_id: 2, replies: 5 } },
				}).db,
			}),
		);
		expect(sameForum.status).toBe(200);
		expect((await sameForum.json()).data.moved).toBe(false);

		const missingForum = await moveThread(
			modReq("PATCH", "/api/v1/moderation/threads/1/move", token, { targetForumId: 999 }),
			makeEnv({
				DB: createMockDb({
					firstResults: { ...mockUser(), [MOVE_THREAD_SQL]: { id: 1, forum_id: 1, replies: 3 } },
				}).db,
			}),
		);
		expect(missingForum.status).toBe(400);
		expect((await missingForum.json()).error.details.message).toBe("Target forum not found");

		for (const role of [1, 2] as const) {
			const t = await makeModToken(role);
			const { db, batchCalls, calls } = createMockDb({
				firstResults: {
					...mockUser(1, role),
					[MOVE_THREAD_SQL]: { id: 1, forum_id: 1, replies: 5 },
					"SELECT id FROM forums WHERE id": { id: 2 },
				},
			});
			const res = await moveThread(
				modReq("PATCH", "/api/v1/moderation/threads/1/move", t, { targetForumId: 2 }),
				makeEnv({ DB: db }),
			);
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({ moved: true, forumId: 2 });
			expect(batchCalls.length).toBe(1);
			const recCleanup = calls.find((c) =>
				c.sql.includes("DELETE FROM forum_recommended_threads WHERE thread_id = ?"),
			);
			expect(recCleanup?.params).toEqual([1]);
		}
	});

	it("deleteThread enforces ownership/role for Mod", async () => {
		const modOther = await makeModToken(3, 2);
		const denied = await deleteThread(
			modReq("DELETE", "/api/v1/moderation/threads/1", modOther),
			makeEnv({
				DB: createMockDb({
					firstResults: {
						[THREAD_SQL]: { id: 1, forum_id: 1, author_id: 10, replies: 3 },
						...mockUser(2, 3, "moduser"),
						...mockForum(1, "moduser"),
					},
				}).db,
			}),
		);
		expect(denied.status).toBe(403);

		const modSelf = await makeModToken(3, 10);
		const selfOk = await deleteThread(
			modReq("DELETE", "/api/v1/moderation/threads/1", modSelf),
			makeEnv({
				DB: createMockDb({
					firstResults: {
						[THREAD_SQL]: { id: 1, forum_id: 1, author_id: 10, replies: 0 },
						...mockUser(10, 3, "moduser"),
						...mockForum(1, ""),
					},
					allResults: { "SELECT author_id FROM posts WHERE thread_id": [{ author_id: 10 }] },
				}).db,
			}),
		);
		expect(selfOk.status).toBe(200);
	});

	it("regression: deleteThread purges attachments and post_comments before posts and thread (FK order)", async () => {
		const adminToken = await makeModToken(1);
		const { db, calls, batchCalls } = createMockDb({
			firstResults: {
				[THREAD_SQL]: { id: 1, forum_id: 1, author_id: 10, replies: 2 },
				...mockUser(),
				...mockForum(),
			},
			allResults: {
				"SELECT author_id FROM posts WHERE thread_id": [
					{ author_id: 10 },
					{ author_id: 10 },
					{ author_id: 20 },
				],
			},
		});
		const res = await deleteThread(
			modReq("DELETE", "/api/v1/moderation/threads/1", adminToken),
			makeEnv({ DB: db }),
		);
		expect(res.status).toBe(200);
		expect((await res.json()).data).toMatchObject({ deleted: true, id: 1 });
		expect(batchCalls.length).toBeGreaterThanOrEqual(1);

		const idxAtt = calls.findIndex((c) =>
			c.sql.includes("DELETE FROM attachments WHERE thread_id IN"),
		);
		const idxComments = calls.findIndex((c) =>
			c.sql.includes("DELETE FROM post_comments WHERE thread_id IN"),
		);
		const idxPosts = calls.findIndex((c) => c.sql.includes("DELETE FROM posts WHERE thread_id"));
		const idxThread = calls.findIndex((c) => c.sql.startsWith("DELETE FROM threads WHERE id"));
		expect(idxAtt).toBeGreaterThanOrEqual(0);
		expect(idxComments).toBeGreaterThanOrEqual(0);
		expect(idxPosts).toBeGreaterThan(idxAtt);
		expect(idxPosts).toBeGreaterThan(idxComments);
		expect(idxThread).toBeGreaterThan(idxPosts);
	});
});

describe("post moderation handlers", () => {
	it("deletePost blocks first post and Mod deleting others while allowing self-delete", async () => {
		const adminToken = await makeModToken(1);
		const firstRes = await deletePost(
			modReq("DELETE", "/api/v1/moderation/posts/1", adminToken),
			makeEnv({
				DB: createMockDb({
					firstResults: {
						...mockAuthUser(1),
						[POST_DEL_SQL]: { id: 1, thread_id: 1, forum_id: 1, author_id: 10, is_first: 1 },
					},
				}).db,
			}),
		);
		expect(firstRes.status).toBe(400);
		expect((await firstRes.json()).error.code).toBe("CANNOT_DELETE_FIRST_POST");

		const modDenied = await deletePost(
			modReq("DELETE", "/api/v1/moderation/posts/5", await makeModToken(3, 2)),
			makeEnv({
				DB: createMockDb({
					firstResults: {
						[POST_DEL_SQL]: { id: 5, thread_id: 1, forum_id: 1, author_id: 10, is_first: 0 },
						...mockUser(2, 3, "moduser"),
						...mockForum(1, "moduser"),
					},
				}).db,
			}),
		);
		expect(modDenied.status).toBe(403);
		expect((await modDenied.json()).error.details.message).toBe(
			"No permission to delete this post",
		);

		const selfDb = createMockDb({
			firstResults: {
				[POST_DEL_SQL]: { id: 5, thread_id: 1, forum_id: 1, author_id: 10, is_first: 0 },
				...mockUser(10, 3, "moduser"),
				...mockForum(),
			},
		});
		const selfRes = await deletePost(
			modReq("DELETE", "/api/v1/moderation/posts/5", await makeModToken(3, 10)),
			makeEnv({ DB: selfDb.db }),
		);
		expect(selfRes.status).toBe(200);
		expect(selfDb.batchCalls.length).toBe(1);
	});

	it("regression: deletePost purges FK children before post delete and recalculates thread before forum", async () => {
		const adminToken = await makeModToken(1);
		const { db, calls, batchCalls } = createMockDb({
			firstResults: {
				[POST_DEL_SQL]: { id: 9, thread_id: 42, forum_id: 7, author_id: 10, is_first: 0 },
				...mockUser(),
				...mockForum(7, ""),
				"SELECT created_at, author_name, author_id": {
					created_at: 1700001234,
					author_name: "alice",
					author_id: 10,
				},
				"SELECT id, subject, last_post_at, last_poster, last_poster_id": {
					id: 42,
					subject: "t",
					last_post_at: 1700001234,
					last_poster: "alice",
					last_poster_id: 10,
				},
			},
		});
		const ok = await deletePost(
			modReq("DELETE", "/api/v1/moderation/posts/9", adminToken),
			makeEnv({ DB: db }),
		);
		expect(ok.status).toBe(200);
		expect((await ok.json()).data).toMatchObject({ deleted: true, id: 9 });
		expect(batchCalls.length).toBe(1);

		const idxAtt = calls.findIndex((c) =>
			c.sql.includes("DELETE FROM attachments WHERE post_id IN"),
		);
		const idxComm = calls.findIndex((c) =>
			c.sql.includes("DELETE FROM post_comments WHERE post_id IN"),
		);
		const idxPost = calls.findIndex((c) => c.sql.startsWith("DELETE FROM posts WHERE id"));
		const idxThreadRecalc = calls.findIndex(
			(c) =>
				c.sql.includes("WITH latest") &&
				c.sql.includes("UPDATE threads SET") &&
				c.params[0] === "[42]",
		);
		const idxForumRecalc = calls.findIndex(
			(c) =>
				c.sql.includes("WITH latest") &&
				c.sql.includes("UPDATE forums SET") &&
				c.params[0] === "[7]",
		);
		expect(idxAtt).toBeGreaterThanOrEqual(0);
		expect(idxComm).toBeGreaterThanOrEqual(0);
		expect(idxPost).toBeGreaterThan(idxAtt);
		expect(idxPost).toBeGreaterThan(idxComm);
		expect(idxThreadRecalc).toBeGreaterThanOrEqual(0);
		expect(idxForumRecalc).toBeGreaterThan(idxThreadRecalc);
	});

	it("editPost validates content and trims before updating", async () => {
		const token = await makeModToken(1);
		for (const content of ["", "   ", 123]) {
			const res = await editPost(
				modReq("PATCH", "/api/v1/moderation/posts/1", token, { content }),
				makeEnv({ DB: createMockDb({ firstResults: { ...mockAuthUser(1) } }).db }),
			);
			expect(res.status).toBe(400);
		}

		const { db, calls } = createMockDb({
			firstResults: {
				...mockUser(),
				...mockForum(),
				[POST_EDIT_SQL]: { id: 5, author_id: 10, forum_id: 1, thread_id: 1, is_first: 0 },
			},
		});
		const res = await editPost(
			modReq("PATCH", "/api/v1/moderation/posts/5", token, { content: "  edited content  " }),
			makeEnv({ DB: db }),
		);
		expect(res.status).toBe(200);
		expect((await res.json()).data).toMatchObject({ id: 5, updated: true });
		expect(calls.find((c) => c.sql.includes("UPDATE posts SET content"))?.params[0]).toBe(
			"edited content",
		);
	});
});

describe("user moderation handlers", () => {
	it.each([
		[
			"muteUser vs Admin",
			muteUser,
			"/api/v1/moderation/users/10/mute",
			1,
			"Cannot mute Admin or SuperMod users",
		],
		["muteUser vs SuperMod", muteUser, "/api/v1/moderation/users/10/mute", 2, ""],
		["banUser vs Admin", banUser, "/api/v1/moderation/users/10/ban", 1, ""],
		["banUser vs SuperMod", banUser, "/api/v1/moderation/users/10/ban", 2, ""],
		["nukeUser vs Admin", nukeUser, "/api/v1/moderation/users/10/nuke", 1, ""],
		["nukeUser vs SuperMod", nukeUser, "/api/v1/moderation/users/10/nuke", 2, ""],
	])("%s returns 403 for protected staff", async (_n, handler, path, targetRole, msg) => {
		const token = await makeModToken(2);
		const { db } = createMockDb({
			firstResults: { ...mockUser(1, 2, "supermod"), ...mockTargetUser(targetRole, 0, "staff") },
		});
		const res = await handler(modReq("POST", path, token), makeEnv({ DB: db }));
		expect(res.status).toBe(403);
		if (msg) expect((await res.json()).error.details.message).toBe(msg);
	});

	it("mute/unmute and ban/unban update status and reject wrong initial state", async () => {
		const adminToken = await makeModToken(1);
		for (const role of [1, 2] as const) {
			const { db, calls } = createMockDb({
				firstResults: { ...mockUser(1, role), ...mockTargetUser(0, 0, "baduser") },
			});
			const res = await muteUser(
				modReq("POST", "/api/v1/moderation/users/10/mute", await makeModToken(role), {
					duration: "7d",
				}),
				makeEnv({ DB: db }),
			);
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({ muted: true, userId: 10, duration: "7d" });
			expect(calls.find((c) => c.sql.includes("UPDATE users SET status = -2"))).toBeDefined();
		}

		const notMuted = await unmuteUser(
			modReq("POST", "/api/v1/moderation/users/10/unmute", adminToken),
			makeEnv({
				DB: createMockDb({
					firstResults: {
						...mockUser(),
						"SELECT id, username, status FROM users": { id: 10, username: "u", status: 0 },
					},
				}).db,
			}),
		);
		expect(notMuted.status).toBe(400);
		expect((await notMuted.json()).error.details.message).toBe("User is not currently muted");

		const unmuteDb = createMockDb({
			firstResults: {
				...mockUser(),
				"SELECT id, username, status FROM users": { id: 10, username: "u", status: -2 },
			},
		});
		const unmuted = await unmuteUser(
			modReq("POST", "/api/v1/moderation/users/10/unmute", adminToken),
			makeEnv({ DB: unmuteDb.db }),
		);
		expect(unmuted.status).toBe(200);
		expect((await unmuted.json()).data.unmuted).toBe(true);
		expect(unmuteDb.calls.find((c) => c.sql.includes("UPDATE users SET status = 0"))).toBeDefined();

		const banDb = createMockDb({
			firstResults: { ...mockUser(), ...mockTargetUser(0, 0, "baduser") },
		});
		const banned = await banUser(
			modReq("POST", "/api/v1/moderation/users/10/ban", adminToken),
			makeEnv({ DB: banDb.db }),
		);
		expect(banned.status).toBe(200);
		expect((await banned.json()).data.banned).toBe(true);
		expect(banDb.calls.find((c) => c.sql.includes("UPDATE users SET status = -1"))).toBeDefined();

		const notBanned = await unbanUser(
			modReq("POST", "/api/v1/moderation/users/10/unban", adminToken),
			makeEnv({
				DB: createMockDb({
					firstResults: {
						...mockUser(),
						"SELECT id, username, status FROM users": { id: 10, username: "u", status: 0 },
					},
				}).db,
			}),
		);
		expect(notBanned.status).toBe(400);

		const unbanDb = createMockDb({
			firstResults: {
				...mockUser(),
				"SELECT id, username, status FROM users": { id: 10, username: "u", status: -1 },
			},
		});
		const unbanned = await unbanUser(
			modReq("POST", "/api/v1/moderation/users/10/unban", adminToken),
			makeEnv({ DB: unbanDb.db }),
		);
		expect(unbanned.status).toBe(200);
		expect((await unbanned.json()).data.unbanned).toBe(true);
		expect(unbanDb.calls.find((c) => c.sql.includes("UPDATE users SET status = 0"))).toBeDefined();
	});

	it("getUserStatus (Admin & SuperMod) and getUserIpRecords return expected shapes", async () => {
		for (const [role, status] of [
			[1, -2],
			[2, -1],
		] as const) {
			const res = await getUserStatus(
				modReq("GET", "/api/v1/moderation/users/10/status", await makeModToken(role)),
				makeEnv({
					DB: createMockDb({
						firstResults: {
							...mockUser(1, role),
							"SELECT id, username, status FROM users": { id: 10, username: "target", status },
						},
					}).db,
				}),
			);
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({ userId: 10, username: "target", status });
		}

		const ipRes = await getUserIpRecords(
			modReq("GET", "/api/v1/moderation/users/10/ip-records", await makeModToken(1)),
			makeEnv({
				DB: createMockDb({
					firstResults: {
						...mockUser(),
						"SELECT id, username FROM users": { id: 10, username: "targetuser" },
					},
				}).db,
			}),
		);
		expect(ipRes.status).toBe(200);
		const ipData = (await ipRes.json()).data;
		expect(ipData.userId).toBe(10);
		expect(ipData.ipRecords).toEqual([]);
		expect(ipData.message).toContain("not currently enabled");
	});

	it("nukeUser zeroes empty user, counts threads/attachments, and propagates batch errors", async () => {
		const token = await makeModToken(1);
		const emptyDb = createMockDb({
			firstResults: { ...mockUser(), ...mockTargetUser(0, 0, "spammer") },
			allResults: {
				"SELECT id, forum_id, digest, sticky FROM threads WHERE author_id": [],
				"SELECT forum_id, COUNT": [],
				"SELECT thread_id, COUNT": [],
			},
		});
		const emptyRes = await nukeUser(
			modReq("POST", "/api/v1/moderation/users/10/nuke", token),
			makeEnv({ DB: emptyDb.db }),
		);
		expect(emptyRes.status).toBe(200);
		expect((await emptyRes.json()).data).toMatchObject({ nuked: true, userId: 10 });
		expect(
			emptyDb.calls.find((c) =>
				c.sql.includes(
					"UPDATE users SET status = -1, threads = 0, posts = 0, digest_posts = 0, credits = 0",
				),
			),
		).toBeDefined();

		const richDb = createMockDb({
			firstResults: {
				...mockUser(),
				...mockTargetUser(0, 0, "spammer"),
				"SELECT COUNT(*) as cnt, json_group_array(DISTINCT post_id) as post_ids FROM attachments": {
					cnt: 3,
					post_ids: "[1,2]",
				},
			},
			allResults: {
				"SELECT p.id, p.thread_id, p.forum_id, p.author_id": [
					{ id: 1, thread_id: 100, forum_id: 1, author_id: 20 },
					{ id: 2, thread_id: 200, forum_id: 3, author_id: 10 },
				],
				"SELECT id, forum_id, digest, sticky FROM threads WHERE author_id": [
					{ id: 100, forum_id: 1, replies: 2 },
					{ id: 101, forum_id: 2, replies: 0 },
				],
				"SELECT forum_id, COUNT": [{ forum_id: 3, cnt: 5 }],
				"SELECT thread_id, COUNT": [{ thread_id: 200, cnt: 5 }],
				"SELECT author_id, COUNT(*) as cnt FROM posts WHERE thread_id IN": [
					{ author_id: 20, cnt: 1 },
				],
			},
		});
		const richRes = await nukeUser(
			modReq("POST", "/api/v1/moderation/users/10/nuke", token),
			makeEnv({ DB: richDb.db }),
		);
		expect(richRes.status).toBe(200);
		expect((await richRes.json()).data).toMatchObject({
			nuked: true,
			threadsDeleted: 2,
			attachmentsDeleted: 3,
		});

		const failDb = createMockDb({
			firstResults: { ...mockUser(), ...mockTargetUser(0, 0, "spammer") },
		});
		failDb.db.batch = vi.fn(async () => {
			throw new Error("D1_ERROR: SQLITE_BUSY: database table is locked");
		}) as unknown as D1Database["batch"];
		await expect(
			nukeUser(
				modReq("POST", "/api/v1/moderation/users/10/nuke", token),
				makeEnv({ DB: failDb.db }),
			),
		).rejects.toThrow("SQLITE_BUSY");
	});

	it("nukeUser uses subquery-based FK purge without expanded IN() even for 200 threads", async () => {
		const THREAD_COUNT = 200;
		const threadRows = Array.from({ length: THREAD_COUNT }, (_, i) => ({
			id: 1000 + i,
			forum_id: (i % 3) + 1,
			replies: 10,
			digest: i === 0 ? 1 : 0,
		}));
		const postRows = threadRows.flatMap((t, idx) => [
			{ id: idx * 2 + 1, thread_id: t.id, forum_id: t.forum_id, author_id: 99 },
			{ id: idx * 2 + 2, thread_id: t.id, forum_id: t.forum_id, author_id: 200 + idx },
		]);

		const { db, calls, batchCalls } = createMockDb({
			firstResults: {
				...mockUser(),
				...mockTargetUser(0, 0, "heavy-poster"),
				"SELECT COUNT(*) as cnt, json_group_array(DISTINCT post_id) as post_ids FROM attachments WHERE author_id":
					{ cnt: 500 },
			},
			allResults: {
				"SELECT id, forum_id, digest, sticky FROM threads WHERE author_id": threadRows,
				"SELECT p.id, p.thread_id, p.forum_id, p.author_id": postRows,
			},
		});
		const res = await nukeUser(
			modReq("POST", "/api/v1/moderation/users/99/nuke", await makeModToken(1)),
			makeEnv({ DB: db }),
		);
		expect(res.status).toBe(200);
		expect((await res.json()).data).toMatchObject({
			threadsDeleted: THREAD_COUNT,
			postsDeleted: postRows.length,
		});

		const idxFkAtt = calls.findIndex((c) =>
			c.sql.includes("DELETE FROM attachments WHERE thread_id IN (SELECT"),
		);
		const idxFkComm = calls.findIndex((c) =>
			c.sql.includes("DELETE FROM post_comments WHERE thread_id IN (SELECT"),
		);
		const idxFkAttPost = calls.findIndex((c) =>
			c.sql.includes("DELETE FROM attachments WHERE post_id IN (SELECT"),
		);
		const idxFkCommPost = calls.findIndex((c) =>
			c.sql.includes("DELETE FROM post_comments WHERE post_id IN (SELECT"),
		);
		const idxDelPosts = calls.findIndex((c) =>
			c.sql.includes("DELETE FROM posts WHERE id IN (SELECT"),
		);
		const idxDelThreads = calls.findIndex((c) => c.sql.includes("DELETE FROM threads WHERE id IN"));
		expect(idxFkAtt).toBeGreaterThanOrEqual(0);
		expect(idxFkComm).toBeGreaterThanOrEqual(0);
		expect(idxFkAttPost).toBeGreaterThanOrEqual(0);
		expect(idxFkCommPost).toBeGreaterThanOrEqual(0);
		expect(idxFkAtt).toBeLessThan(idxDelPosts);
		expect(idxDelPosts).toBeLessThan(idxDelThreads);

		for (const c of calls) {
			if (c.sql.includes("DELETE FROM")) {
				expect(/IN\s*\(\s*\?/.test(c.sql) && !c.sql.includes("SELECT")).toBe(false);
			}
		}
		expect(
			calls.find(
				(c) =>
					c.sql.includes("SELECT p.id, p.thread_id, p.forum_id, p.author_id") &&
					c.sql.includes("thread_id IN (SELECT"),
			),
		).toBeDefined();
		expect(batchCalls).toHaveLength(2);
		expect(batchCalls[0]).toHaveLength(2);
		expect(batchCalls[1].length).toBeLessThanOrEqual(12);
	});
});
