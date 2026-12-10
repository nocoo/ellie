import { describe, expect, it } from "vitest";
import { batchDelete, getById, list, remove, update } from "../../../../src/handlers/admin/post";
import { createMockDb, makeD1PostRow, makeEnv } from "../../../helpers";

const adminEnv = (db: D1Database) => makeEnv({ DB: db });
const replyRow = (id: number, over?: Record<string, unknown>) =>
	makeD1PostRow({ id, thread_id: 5, forum_id: 10, is_first: 0, ...over });

function req(
	method: string,
	path: string,
	body?: unknown,
	extraHeaders: Record<string, string> = {},
): Request {
	const headers: Record<string, string> = { ...extraHeaders };
	if (body !== undefined) headers["Content-Type"] = "application/json";
	return new Request(`https://api.example.com${path}`, {
		method,
		headers,
		...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
	});
}

function actorReq(method: string, path: string, body?: unknown): Request {
	return req(method, path, body, {
		"X-API-Key": "test-api-key",
		"X-Admin-Actor-Email": "alice@example.com",
		"X-Admin-Actor-Name": "Alice",
		"CF-Connecting-IP": "5.6.7.8",
	});
}

const findAuditInsert = (calls: { sql: string; params: unknown[] }[]) =>
	calls.find((c) => c.sql.includes("INSERT INTO admin_logs"));

function assertChildPurgeBeforePostDelete(calls: { sql: string; params: unknown[] }[]) {
	const idxAtt = calls.findIndex((c) => c.sql.includes("DELETE FROM attachments WHERE post_id IN"));
	const idxComments = calls.findIndex((c) =>
		c.sql.includes("DELETE FROM post_comments WHERE post_id IN"),
	);
	const idxPosts = calls.findIndex((c) => c.sql.startsWith("DELETE FROM posts WHERE id"));
	expect(idxAtt).toBeGreaterThanOrEqual(0);
	expect(idxComments).toBeGreaterThanOrEqual(0);
	expect(idxPosts).toBeGreaterThan(idxAtt);
	expect(idxPosts).toBeGreaterThan(idxComments);
}

describe("admin post handlers", () => {
	describe("list", () => {
		it("lists posts with pagination metadata and rejects invalid page", async () => {
			const { db } = createMockDb({
				allResults: { "FROM posts": [makeD1PostRow({ id: 1 }), makeD1PostRow({ id: 2 })] },
				firstResults: { "SELECT COUNT": { total: 2 } },
			});
			const res = await list(req("GET", "/api/admin/posts?page=1&limit=20"), adminEnv(db));
			const body = await res.json();
			expect(res.status).toBe(200);
			expect(body.data).toHaveLength(2);
			expect(body.meta).toMatchObject({ total: 2, page: 1, pages: 1 });

			const bad = await list(req("GET", "/api/admin/posts?page=0"), adminEnv(createMockDb({}).db));
			expect(bad.status).toBe(400);
			expect((await bad.json()).error.details.message).toBe("Invalid page number");
		});

		it.each<[string, string, number, string, unknown, string?]>([
			["threadId filter", "?threadId=5", 0, "thread_id =", 5],
			["authorId filter", "?authorId=123", 0, "author_id =", 123],
			["authorName search", "?authorName=alice", 0, "author_id IN (SELECT id FROM users", "alice"],
			["content LIKE search", "?threadId=1&content=test", 0, "content LIKE", "%test%"],
			["page 2 offset", "?page=2&limit=20", 50, "OFFSET", 20],
			[
				"sort=position_asc",
				"?threadId=5&sort=position_asc",
				1,
				"ORDER BY",
				undefined,
				"position ASC",
			],
			["invalid sort fallback", "?sort=invalid_sort", 0, "ORDER BY", undefined, "id DESC"],
		])("applies %s", async (_name, query, total, sqlKey, expectedParam, expectedSql) => {
			const { db, calls } = createMockDb({
				allResults: { "FROM posts": total === 1 ? [makeD1PostRow({ id: 1, position: 1 })] : [] },
				firstResults: { "SELECT COUNT": { total } },
			});
			expect((await list(req("GET", `/api/admin/posts${query}`), adminEnv(db))).status).toBe(200);
			const call = calls.find((c) => c.sql.includes(sqlKey));
			if (expectedParam !== undefined) expect(call?.params).toContain(expectedParam);
			if (expectedSql !== undefined) expect(call?.sql).toContain(expectedSql);
		});
	});

	describe("getById", () => {
		it("returns post by ID", async () => {
			const { db } = createMockDb({
				firstResults: { "SELECT * FROM posts": makeD1PostRow({ id: 42, content: "<p>Hello</p>" }) },
			});
			const res = await getById(req("GET", "/api/admin/posts/42"), adminEnv(db));
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({ id: 42, content: "<p>Hello</p>" });
		});

		it.each<[string, string, number, string?, string?]>([
			["non-existent post", "999", 404, "POST_NOT_FOUND"],
			["invalid post ID", "abc", 400, undefined, "Invalid post ID"],
		])("rejects %s", async (_name, id, status, code, msg) => {
			const res = await getById(req("GET", `/api/admin/posts/${id}`), adminEnv(createMockDb().db));
			expect(res.status).toBe(status);
			const body = await res.json();
			if (code) expect(body.error.code).toBe(code);
			if (msg) expect(body.error.details.message).toBe(msg);
		});
	});

	describe("update", () => {
		it("updates post content", async () => {
			const { db } = createMockDb({
				firstResults: {
					"SELECT * FROM posts": makeD1PostRow({ id: 42, content: "<p>Old content</p>" }),
					"SELECT * FROM posts WHERE id": makeD1PostRow({ id: 42, content: "<p>New content</p>" }),
				},
			});
			const res = await update(
				req("PATCH", "/api/admin/posts/42", { content: "<p>New content</p>" }),
				adminEnv(db),
			);
			expect(res.status).toBe(200);
			expect((await res.json()).data.id).toBe(42);
		});

		it.each<[string, string, unknown, boolean, number, string?, string?]>([
			[
				"empty content",
				"42",
				{ content: "" },
				true,
				400,
				undefined,
				"content must be a non-empty string",
			],
			[
				"non-string content",
				"42",
				{ content: 123 },
				true,
				400,
				undefined,
				"content must be a non-empty string",
			],
			["empty body", "42", {}, true, 400, undefined, "At least one field must be provided"],
			["non-existent post", "999", { content: "<p>Updated</p>" }, false, 404, "POST_NOT_FOUND"],
			[
				"invalid post ID",
				"abc",
				{ content: "<p>Updated</p>" },
				false,
				400,
				undefined,
				"Invalid post ID",
			],
			["malformed JSON", "42", "invalid json", false, 400, "INVALID_BODY"],
		])("rejects %s", async (_name, id, body, exists, status, code, msg) => {
			const { db } = createMockDb({
				firstResults: { "SELECT * FROM posts": exists ? makeD1PostRow({ id: 42 }) : null },
			});
			const res = await update(req("PATCH", `/api/admin/posts/${id}`, body), adminEnv(db));
			expect(res.status).toBe(status);
			const data = await res.json();
			if (code) expect(data.error.code).toBe(code);
			if (msg) expect(data.error.details.message).toBe(msg);
		});
	});

	describe("remove", () => {
		it("deletes non-first post atomically and purges children before post row (FK regression)", async () => {
			const { db, calls, batchCalls } = createMockDb({
				firstResults: { "SELECT * FROM posts WHERE id": replyRow(42) },
			});
			const res = await remove(req("DELETE", "/api/admin/posts/42"), adminEnv(db));
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({ deleted: true, id: 42 });
			expect(batchCalls).toHaveLength(1);
			expect(batchCalls[0]).toHaveLength(6);
			assertChildPurgeBeforePostDelete(calls);
		});

		it("refuses to delete first post with CORS headers", async () => {
			const { db } = createMockDb({
				firstResults: { "SELECT * FROM posts WHERE id": makeD1PostRow({ id: 1, is_first: 1 }) },
			});
			const res = await remove(
				req("DELETE", "/api/admin/posts/1", undefined, { Origin: "http://localhost:3000" }),
				adminEnv(db),
			);
			expect(res.status).toBe(400);
			expect(res.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:3000");
			const body = await res.json();
			expect(body.error.code).toBe("CANNOT_DELETE_FIRST_POST");
			expect(body.error.details.message).toBe(
				"Cannot delete the first post — delete the thread instead",
			);
		});

		it.each<[string, string, number, string?, string?]>([
			["non-existent post", "999", 404, "POST_NOT_FOUND"],
			["invalid post ID", "abc", 400, undefined, "Invalid post ID"],
		])("rejects %s", async (_name, id, status, code, msg) => {
			const { db } = createMockDb({ firstResults: { "SELECT * FROM posts WHERE id": null } });
			const res = await remove(req("DELETE", `/api/admin/posts/${id}`), adminEnv(db));
			expect(res.status).toBe(status);
			const body = await res.json();
			if (code) expect(body.error.code).toBe(code);
			if (msg) expect(body.error.details.message).toBe(msg);
		});
	});

	describe("batchDelete", () => {
		const SELECT_KEY = "SELECT id, thread_id, forum_id, author_id, is_first FROM posts";

		it("deletes multiple posts in one batch and purges children before posts (FK regression)", async () => {
			const rows = [replyRow(1), replyRow(2), replyRow(3, { thread_id: 6 })];
			const { db, calls, batchCalls } = createMockDb({ allResults: { [SELECT_KEY]: rows } });
			const res = await batchDelete(
				req("POST", "/api/admin/posts/batch-delete", { ids: [1, 2, 3] }),
				adminEnv(db),
			);
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({ deleted: true, count: 3, skipped: [] });
			expect(calls.find((c) => c.sql.includes("WHERE id IN"))).toBeDefined();
			expect(batchCalls).toHaveLength(1);
			expect(batchCalls[0]).toHaveLength(6);
			assertChildPurgeBeforePostDelete(calls);
		});

		it.each<[string, unknown[], ReturnType<typeof makeD1PostRow>[], number, number[]]>([
			["skips first post", [1, 2], [replyRow(1, { is_first: 1 }), replyRow(2)], 1, [1]],
			[
				"all first posts skipped",
				[1, 2],
				[makeD1PostRow({ id: 1, is_first: 1 }), makeD1PostRow({ id: 2, is_first: 1 })],
				0,
				[1, 2],
			],
			["filters non-number ids", [1, 2, "abc"], [replyRow(1), replyRow(2)], 2, []],
		])("%s", async (_name, ids, rows, expectedCount, expectedSkipped) => {
			const { db } = createMockDb({ allResults: { [SELECT_KEY]: rows } });
			const res = await batchDelete(
				req("POST", "/api/admin/posts/batch-delete", { ids }),
				adminEnv(db),
			);
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({
				count: expectedCount,
				skipped: expectedSkipped,
			});
		});

		it.each<[string, unknown, string?, string?]>([
			["empty ids array", { ids: [] }, undefined, "ids must be a non-empty array"],
			["non-array ids", { ids: "1,2,3" }, undefined, "ids must be a non-empty array"],
			[
				"over 100 ids",
				{ ids: Array.from({ length: 101 }, (_, i) => i + 1) },
				"BATCH_LIMIT_EXCEEDED",
			],
			["all non-numeric ids", { ids: ["abc", "def"] }, undefined, "ids must contain valid numbers"],
			["malformed JSON", "invalid json", "INVALID_BODY"],
		])("returns 400 for %s", async (_name, body, code, msg) => {
			const res = await batchDelete(
				req("POST", "/api/admin/posts/batch-delete", body),
				adminEnv(createMockDb().db),
			);
			expect(res.status).toBe(400);
			const data = await res.json();
			if (code) expect(data.error.code).toBe(code);
			if (msg) expect(data.error.details.message).toBe(msg);
		});
	});

	describe("F3-b audit instrumentation", () => {
		it("PATCH writes post.update with content lengths only (no raw content leak)", async () => {
			const existing = makeD1PostRow({
				id: 50,
				thread_id: 7,
				forum_id: 3,
				author_id: 99,
				content: "old content",
			});
			const updated = makeD1PostRow({
				id: 50,
				thread_id: 7,
				forum_id: 3,
				author_id: 99,
				content: "new content with more text",
			});
			const { db, calls } = createMockDb({
				firstResults: { "SELECT * FROM posts WHERE id": existing, "SELECT * FROM posts": updated },
			});
			const res = await update(
				actorReq("PATCH", "/api/admin/posts/50", { content: "new content with more text" }),
				adminEnv(db),
			);
			expect(res.status).toBe(200);
			const insert = findAuditInsert(calls);
			expect(insert?.params.slice(2, 5)).toEqual(["post.update", "post", 50]);
			const details = JSON.parse(insert?.params[5] as string);
			expect(details).toMatchObject({
				threadId: 7,
				forumId: 3,
				authorId: 99,
				contentLengthBefore: "old content".length,
				contentLengthAfter: "new content with more text".length,
				contentChanged: true,
				changedFields: ["content"],
				actorEmail: "alice@example.com",
			});
			expect(JSON.stringify(details)).not.toContain("new content with more text");
		});

		it.each<[string, ReturnType<typeof makeD1PostRow> | null, string, number]>([
			["PATCH no-op", makeD1PostRow({ id: 50, content: "same" }), "same", 200],
			["PATCH 404", null, "x", 404],
		])("%s does not write audit row", async (_name, row, content, status) => {
			const { db, calls } = createMockDb(
				row
					? { firstResults: { "SELECT * FROM posts WHERE id": row, "SELECT * FROM posts": row } }
					: {},
			);
			expect(
				(await update(actorReq("PATCH", "/api/admin/posts/50", { content }), adminEnv(db))).status,
			).toBe(status);
			expect(findAuditInsert(calls)).toBeUndefined();
		});

		it("DELETE writes post.delete metadata and skips audit on 400/404", async () => {
			const ok = createMockDb({
				firstResults: {
					"SELECT * FROM posts": makeD1PostRow({
						id: 60,
						thread_id: 8,
						forum_id: 4,
						author_id: 77,
						is_first: 0,
					}),
				},
			});
			expect(
				(await remove(actorReq("DELETE", "/api/admin/posts/60"), adminEnv(ok.db))).status,
			).toBe(200);
			const insert = findAuditInsert(ok.calls);
			expect(insert?.params[2]).toBe("post.delete");
			expect(insert?.params[4]).toBe(60);
			expect(JSON.parse(insert?.params[5] as string)).toMatchObject({
				threadId: 8,
				forumId: 4,
				authorId: 77,
				isFirst: false,
			});

			for (const [row, status] of [
				[makeD1PostRow({ id: 61, is_first: 1 }), 400],
				[null, 404],
			] as const) {
				const { db, calls } = createMockDb({ firstResults: { "SELECT * FROM posts": row } });
				expect((await remove(actorReq("DELETE", "/api/admin/posts/61"), adminEnv(db))).status).toBe(
					status,
				);
				expect(findAuditInsert(calls)).toBeUndefined();
			}
		});

		it("batch-delete writes one post.batch_delete row and skips when all skipped", async () => {
			const mixed = createMockDb({
				allResults: {
					"FROM posts WHERE id IN": [
						{ id: 1, thread_id: 7, forum_id: 3, author_id: 99, is_first: 0 },
						{ id: 2, thread_id: 7, forum_id: 3, author_id: 99, is_first: 0 },
						{ id: 3, thread_id: 7, forum_id: 3, author_id: 99, is_first: 1 },
					],
				},
			});
			expect(
				(
					await batchDelete(
						actorReq("POST", "/api/admin/posts/batch-delete", { ids: [1, 2, 3] }),
						adminEnv(mixed.db),
					)
				).status,
			).toBe(200);
			const insert = findAuditInsert(mixed.calls);
			expect(insert?.params[2]).toBe("post.batch_delete");
			expect(insert?.params[4]).toBeNull();
			expect(JSON.parse(insert?.params[5] as string)).toMatchObject({
				ids: [1, 2],
				count: 2,
				skippedFirstPostIds: [3],
			});

			const allFirst = createMockDb({
				allResults: {
					"FROM posts WHERE id IN": [
						{ id: 1, thread_id: 7, forum_id: 3, author_id: 99, is_first: 1 },
					],
				},
			});
			expect(
				(
					await batchDelete(
						actorReq("POST", "/api/admin/posts/batch-delete", { ids: [1] }),
						adminEnv(allFirst.db),
					)
				).status,
			).toBe(200);
			expect(findAuditInsert(allFirst.calls)).toBeUndefined();
		});
	});
});
