import { describe, expect, it } from "vitest";
import {
	batchDelete,
	batchMove,
	getById,
	list,
	remove,
	update,
} from "../../../../src/handlers/admin/thread";
import { createAdminRequest, createMockDb, makeD1ThreadRow, makeEnv } from "../../../helpers";

const BASE = "/api/admin/threads";
const S = {
	byId: "SELECT * FROM threads WHERE id",
	all: "SELECT * FROM threads",
	delSnap: "SELECT id, forum_id, author_id, digest, sticky FROM threads WHERE id IN",
	moveSnap: "SELECT id, forum_id, replies, sticky, digest FROM threads",
} as const;

describe("admin thread handlers", () => {
	const envOf = (db: D1Database) => makeEnv({ DB: db });
	const req = (m: string, p: string, b?: unknown) => createAdminRequest(m, `${BASE}${p}`, b);
	const rawReq = (m: string, p: string, body?: string, extra?: Record<string, string>) =>
		new Request(`https://api.example.com${BASE}${p}`, {
			method: m,
			headers: { "X-API-Key": "test-api-key", ...extra },
			...(body !== undefined ? { body } : {}),
		});
	const actorReq = (m: string, p: string, b?: unknown) =>
		rawReq(m, p, b !== undefined ? JSON.stringify(b) : undefined, {
			"Content-Type": "application/json",
			"X-Admin-Actor-Email": "alice@example.com",
			"X-Admin-Actor-Name": "Alice",
			"CF-Connecting-IP": "5.6.7.8",
		});
	const auditOf = (calls: { sql: string; params: unknown[] }[]) =>
		calls.find((c) => c.sql.includes("INSERT INTO admin_logs"));
	const updateDb = (
		existing: Record<string, unknown>,
		updated: Record<string, unknown> = existing,
		extra?: Record<string, unknown>,
	) => createMockDb({ firstResults: { [S.byId]: existing, [S.all]: updated, ...extra } });

	const expectErr = async (
		res: Response,
		status: number,
		exp?: { code?: string; msg?: string },
	) => {
		expect(res.status).toBe(status);
		if (!exp) return;
		const body = await res.json();
		if (exp.code) expect(body.error.code).toBe(exp.code);
		if (exp.msg) expect(body.error.details.message).toBe(exp.msg);
	};

	describe("list", () => {
		it("lists threads with pagination metadata and page 2 offset", async () => {
			const { db } = createMockDb({
				allResults: { [S.all]: [makeD1ThreadRow({ id: 1 }), makeD1ThreadRow({ id: 2 })] },
				firstResults: { "SELECT COUNT": { total: 2 } },
			});
			const res = await list(req("GET", "?page=1&limit=20"), envOf(db));
			const body = await res.json();
			expect(res.status).toBe(200);
			expect(body.data).toHaveLength(2);
			expect(body.meta).toMatchObject({ total: 2, page: 1, pages: 1 });

			const { db: db2, calls } = createMockDb({
				allResults: { [S.all]: [] },
				firstResults: { "SELECT COUNT(*) as total": { total: 50 } },
			});
			const res2 = await list(req("GET", "?page=2&limit=20"), envOf(db2));
			expect(res2.status).toBe(200);
			expect(calls.find((c) => c.params.includes(20))?.params).toContain(20);
		});

		it.each([
			["forumId", "forumId=5", "forum_id =", 5],
			["authorId", "authorId=123", "author_id =", 123],
			["authorName", "authorName=alice", "author_id IN (SELECT id FROM users", "alice"],
			["subject", "forumId=1&subject=test", "subject LIKE", "%test%"],
			["sticky", "sticky=1", "sticky =", 1],
			["closed", "closed=1", "closed =", 1],
			["digest", "digest=2", "digest =", 2],
			["highlight", "highlight=1", "highlight =", 1],
		])("filters by %s", async (_name, query, sqlPart, expectedParam) => {
			const { db, calls } = createMockDb({
				allResults: { [S.all]: [] },
				firstResults: { "SELECT COUNT": { total: 0 } },
			});
			const res = await list(req("GET", `?${query}`), envOf(db));
			expect(res.status).toBe(200);
			expect(calls.find((c) => c.sql.includes(sqlPart))?.params).toContain(expectedParam);
		});

		it("rejects invalid page number", async () => {
			const res = await list(req("GET", "?page=0"), envOf(createMockDb({}).db));
			await expectErr(res, 400, { msg: "Invalid page number" });
		});
	});

	describe("getById", () => {
		it("returns thread mapped to camelCase without exposing internal fields", async () => {
			const { db } = createMockDb({
				firstResults: {
					[S.all]: makeD1ThreadRow({
						id: 42,
						subject: "Test Thread",
						forum_id: 5,
						author_id: 99,
						author_name: "bob",
					}),
				},
			});
			const res = await getById(req("GET", "/42"), envOf(db));
			const body = await res.json();
			expect(res.status).toBe(200);
			expect(body.data).toMatchObject({
				id: 42,
				subject: "Test Thread",
				forumId: 5,
				authorId: 99,
				authorName: "bob",
			});
			expect(body.data.post_table_id).toBeUndefined();
		});

		it.each([
			["non-existent thread", "/999", 404, { code: "THREAD_NOT_FOUND" }],
			["invalid thread ID", "/abc", 400, { msg: "Invalid thread ID" }],
		])("rejects %s", async (_label, path, status, exp) => {
			await expectErr(await getById(req("GET", path), envOf(createMockDb().db)), status, exp);
		});
	});

	describe("update", () => {
		it.each([
			["subject", { subject: "Old Title" }, { subject: "New Title" }, "New Title"],
			["sticky", { sticky: 0 }, { sticky: 2 }, 2],
			["digest", { digest: 0 }, { digest: 3 }, 3],
			["closed", { closed: 0 }, { closed: 1 }, 1],
			["highlight", { highlight: 0 }, { highlight: 1 }, 1],
		])("updates %s without firing move batch", async (_label, before, patch, expectedParam) => {
			const { db, calls, batchCalls } = updateDb(
				makeD1ThreadRow({ id: 42, forum_id: 5, replies: 10, ...before }),
				makeD1ThreadRow({ id: 42, forum_id: 5, replies: 10, ...patch }),
			);
			const res = await update(req("PATCH", "/42", patch), envOf(db));
			expect(res.status).toBe(200);
			expect(calls.find((c) => c.sql.includes("UPDATE threads SET"))?.params).toContain(
				expectedParam,
			);
			expect(batchCalls).toHaveLength(0);
		});

		it("updates multiple fields at once", async () => {
			const { db, calls } = updateDb(
				makeD1ThreadRow({ id: 42 }),
				makeD1ThreadRow({ id: 42, sticky: 1, closed: 1, digest: 2 }),
			);
			const res = await update(req("PATCH", "/42", { sticky: 1, closed: 1, digest: 2 }), envOf(db));
			expect(res.status).toBe(200);
			const params = calls.find((c) => c.sql.includes("UPDATE threads SET"))?.params;
			expect(params).toContain(1);
			expect(params).toContain(2);
		});

		it("moves forumId and runs 4-statement afterUpdate batch", async () => {
			const { db, batchCalls } = updateDb(
				makeD1ThreadRow({ id: 42, forum_id: 5, replies: 10 }),
				makeD1ThreadRow({ id: 42, forum_id: 10, replies: 10 }),
				{ "SELECT id FROM forums": { id: 10 } },
			);
			const res = await update(req("PATCH", "/42", { forumId: 10 }), envOf(db));
			expect(res.status).toBe(200);
			expect(batchCalls).toHaveLength(1);
			expect(batchCalls[0]).toHaveLength(4);
		});

		it("rejects move to non-existent target forum and includes CORS headers", async () => {
			const { db } = createMockDb({
				firstResults: { [S.byId]: makeD1ThreadRow({ id: 42, forum_id: 5 }) },
			});
			const res = await update(
				rawReq("PATCH", "/42", JSON.stringify({ forumId: 999 }), {
					"Content-Type": "application/json",
					Origin: "http://localhost:3000",
				}),
				envOf(db),
			);
			expect(res.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:3000");
			await expectErr(res, 400, { msg: "Target forum not found" });
		});

		it.each([
			["empty body", {}, "At least one field must be provided"],
			["out-of-range sticky", { sticky: 5 }, "sticky must be 0-3"],
			["non-integer sticky", { sticky: "high" }, "sticky must be an integer"],
			["invalid digest", { digest: -1 }, "digest must be 0-3"],
			["invalid closed", { closed: 2 }, "closed must be 0 or 1"],
			["too long subject", { subject: "x".repeat(201) }, "subject must be at most 200 characters"],
			["empty subject", { subject: "  " }, "subject cannot be empty"],
			["negative highlight", { highlight: -1 }, "highlight must be >= 0"],
			["non-positive forumId", { forumId: 0 }, "forumId must be a positive integer"],
		])("rejects %s", async (_label, payload, msg) => {
			const { db } = createMockDb({ firstResults: { [S.byId]: makeD1ThreadRow({ id: 42 }) } });
			await expectErr(await update(req("PATCH", "/42", payload), envOf(db)), 400, { msg });
		});

		it.each([
			[
				"non-existent thread",
				req("PATCH", "/999", { sticky: 1 }),
				404,
				{ code: "THREAD_NOT_FOUND" },
			],
			["invalid thread ID", req("PATCH", "/abc", { sticky: 1 }), 400, { msg: "Invalid thread ID" }],
			["malformed JSON", rawReq("PATCH", "/42", "invalid json"), 400, { code: "INVALID_BODY" }],
		])("rejects %s", async (_label, request, status, exp) => {
			await expectErr(await update(request, envOf(createMockDb().db)), status, exp);
		});
	});

	describe("remove", () => {
		it("deletes thread, sums per-author posts, and commits in one batch", async () => {
			const { db, batchCalls } = createMockDb({
				firstResults: { [S.all]: makeD1ThreadRow({ id: 42, forum_id: 5, replies: 10 }) },
				allResults: {
					"SELECT author_id, COUNT(*)": [
						{ author_id: 1, cnt: 4 },
						{ author_id: 2, cnt: 7 },
					],
				},
			});
			const res = await remove(req("DELETE", "/42"), envOf(db));
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({ deleted: true, postsDeleted: 11 });
			expect(batchCalls).toHaveLength(1);
			expect(batchCalls[0].length).toBeLessThanOrEqual(9);
		});

		it("handles thread with zero posts", async () => {
			const { db } = createMockDb({
				firstResults: {
					[S.all]: makeD1ThreadRow({ id: 42, forum_id: 5, replies: 0 }),
					"SELECT COUNT": { cnt: 0 },
				},
			});
			const res = await remove(req("DELETE", "/42"), envOf(db));
			expect(res.status).toBe(200);
			expect((await res.json()).data.postsDeleted).toBe(0);
		});

		it.each([
			["non-existent thread", "/999", 404],
			["invalid thread ID", "/abc", 400],
		])("rejects %s", async (_label, path, status) => {
			const { db } = createMockDb({ firstResults: { [S.all]: null } });
			expect((await remove(req("DELETE", path), envOf(db))).status).toBe(status);
		});
	});

	describe("batchDelete", () => {
		it("deletes multiple threads and returns count 0 when none found", async () => {
			const { db } = createMockDb({
				allResults: {
					[S.delSnap]: [
						makeD1ThreadRow({ id: 1, forum_id: 5, replies: 2 }),
						makeD1ThreadRow({ id: 2, forum_id: 5, replies: 3 }),
					],
				},
			});
			const res = await batchDelete(req("POST", "/batch-delete", { ids: [1, 2] }), envOf(db));
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({ deleted: true, count: 2 });

			const emptyRes = await batchDelete(
				req("POST", "/batch-delete", { ids: [999, 1000] }),
				envOf(createMockDb().db),
			);
			expect(emptyRes.status).toBe(200);
			expect((await emptyRes.json()).data.count).toBe(0);
		});

		it.each([
			["empty ids", { ids: [] }, { msg: "ids must be a non-empty array" }],
			["non-array ids", { ids: "1,2,3" }, { msg: "ids must be a non-empty array" }],
			["missing ids", {}, undefined],
			[
				"over 100 ids",
				{ ids: Array.from({ length: 101 }, (_, i) => i) },
				{ code: "BATCH_LIMIT_EXCEEDED" },
			],
		])("rejects %s", async (_label, payload, exp) => {
			const res = await batchDelete(
				req("POST", "/batch-delete", payload),
				envOf(createMockDb().db),
			);
			await expectErr(res, 400, exp);
		});

		it("cascade-deletes children before posts before threads and decrements author counters", async () => {
			const { db, calls, batchCalls } = createMockDb({
				allResults: {
					[S.delSnap]: [{ id: 10, forum_id: 5, author_id: 100 }],
					"SELECT thread_id, author_id, COUNT": [
						{ thread_id: 10, author_id: 100, cnt: 1 },
						{ thread_id: 10, author_id: 200, cnt: 2 },
					],
				},
			});
			const res = await batchDelete(req("POST", "/batch-delete", { ids: [10] }), envOf(db));
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({ deleted: true, count: 1 });
			expect(batchCalls).toHaveLength(1);

			const idx = (s: string) => calls.findIndex((c) => c.sql.includes(s));
			const idxAtt = idx("DELETE FROM attachments WHERE thread_id IN");
			const idxComments = idx("DELETE FROM post_comments WHERE thread_id IN");
			const idxPosts = idx("DELETE FROM posts WHERE thread_id IN");
			const idxThreads = idx("DELETE FROM threads WHERE id IN");
			expect(idxAtt).toBeGreaterThanOrEqual(0);
			expect(idxComments).toBeGreaterThanOrEqual(0);
			expect(idxPosts).toBeGreaterThan(idxAtt);
			expect(idxPosts).toBeGreaterThan(idxComments);
			expect(idxThreads).toBeGreaterThan(idxPosts);
			expect(
				calls.find((c) =>
					c.sql.includes("UPDATE users SET threads = MAX(0, threads - delta.value)"),
				)?.params,
			).toEqual(['{"100":1}']);
		});
	});

	describe("batchMove", () => {
		const row = (id: number, forum_id: number, replies: number) =>
			makeD1ThreadRow({ id, forum_id, replies });

		it.each([
			["single source forum", [row(1, 5, 2), row(2, 5, 3)], [1, 2], 2],
			["multiple source forums", [row(1, 5, 2), row(2, 7, 3), row(3, 5, 1)], [1, 2, 3], 3],
		])("moves threads from %s in one 4-statement batch", async (_label, rows, ids, count) => {
			const { db, batchCalls } = createMockDb({
				firstResults: { "SELECT id FROM forums": { id: 10 } },
				allResults: { [S.moveSnap]: rows },
			});
			const res = await batchMove(req("POST", "/batch-move", { ids, forumId: 10 }), envOf(db));
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({ moved: true, count, forumId: 10 });
			expect(batchCalls).toHaveLength(1);
			expect(batchCalls[0]).toHaveLength(4);
		});

		it.each([
			["all already in target", [row(1, 10, 2), row(2, 10, 3)], [1, 2]],
			["no matching threads", [], [999, 1000]],
		])("returns count 0 with no batch when %s", async (_label, rows, ids) => {
			const { db, batchCalls } = createMockDb({
				firstResults: { "SELECT id FROM forums": { id: 10 } },
				allResults: { [S.moveSnap]: rows },
			});
			const res = await batchMove(req("POST", "/batch-move", { ids, forumId: 10 }), envOf(db));
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({ moved: true, count: 0 });
			expect(batchCalls).toHaveLength(0);
		});

		it.each([
			["missing ids", { forumId: 10 }, { msg: "ids must be a non-empty array" }],
			["empty ids", { ids: [], forumId: 10 }, { msg: "ids must be a non-empty array" }],
			[
				"over 100 ids",
				{ ids: Array.from({ length: 101 }, (_, i) => i + 1), forumId: 10 },
				{ code: "BATCH_LIMIT_EXCEEDED" },
			],
			["missing forumId", { ids: [1, 2] }, { msg: "forumId must be a positive integer" }],
			[
				"non-positive forumId",
				{ ids: [1, 2], forumId: 0 },
				{ msg: "forumId must be a positive integer" },
			],
			[
				"non-existent target forum",
				{ ids: [1, 2], forumId: 999 },
				{ msg: "Target forum not found" },
			],
			["malformed JSON", "invalid json", { code: "INVALID_BODY" }],
		])("rejects %s", async (_label, payload, exp) => {
			const request =
				typeof payload === "string"
					? rawReq("POST", "/batch-move", payload)
					: req("POST", "/batch-move", payload);
			await expectErr(await batchMove(request, envOf(createMockDb().db)), 400, exp);
		});
	});

	describe("F3-b audit instrumentation", () => {
		it("PATCH writes thread.update with subject length-only and before/after for other fields", async () => {
			const { db, calls } = updateDb(
				makeD1ThreadRow({ id: 42, forum_id: 5, author_id: 99, subject: "Old Title", sticky: 0 }),
				makeD1ThreadRow({ id: 42, forum_id: 5, author_id: 99, subject: "New Title", sticky: 0 }),
			);
			const res = await update(actorReq("PATCH", "/42", { subject: "New Title" }), envOf(db));
			expect(res.status).toBe(200);
			const insert = auditOf(calls);
			expect(insert?.params.slice(2, 5)).toEqual(["thread.update", "thread", 42]);
			const details = JSON.parse(insert?.params[5] as string);
			expect(details).toMatchObject({
				changedFields: ["subject"],
				subjectLengthBefore: "Old Title".length,
				subjectLengthAfter: "New Title".length,
				forumId: 5,
				authorId: 99,
				actorEmail: "alice@example.com",
			});
			expect(details.before).toBeUndefined();
			expect(details.after).toBeUndefined();

			const { db: db2, calls: calls2 } = updateDb(
				makeD1ThreadRow({ id: 42, sticky: 0, closed: 0 }),
				makeD1ThreadRow({ id: 42, sticky: 2, closed: 1 }),
			);
			expect(
				(await update(actorReq("PATCH", "/42", { sticky: 2, closed: 1 }), envOf(db2))).status,
			).toBe(200);
			const d2 = JSON.parse(auditOf(calls2)?.params[5] as string);
			expect(d2.changedFields).toEqual(expect.arrayContaining(["sticky", "closed"]));
			expect(d2.before).toMatchObject({ sticky: 0, closed: 0 });
			expect(d2.after).toMatchObject({ sticky: 2, closed: 1 });
		});

		it("DELETE writes thread.delete with forumId/authorId/postsDeleted", async () => {
			const { db, calls } = createMockDb({
				firstResults: {
					[S.all]: makeD1ThreadRow({ id: 42, forum_id: 5, author_id: 100, replies: 10 }),
				},
				allResults: {
					"SELECT author_id, COUNT(*)": [
						{ author_id: 1, cnt: 4 },
						{ author_id: 2, cnt: 7 },
					],
				},
			});
			expect((await remove(actorReq("DELETE", "/42"), envOf(db))).status).toBe(200);
			const insert = auditOf(calls);
			expect(insert?.params[2]).toBe("thread.delete");
			expect(insert?.params[4]).toBe(42);
			expect(JSON.parse(insert?.params[5] as string)).toMatchObject({
				forumId: 5,
				authorId: 100,
				postsDeleted: 11,
			});
		});

		it("batch-delete and batch-move write single audit rows with snapshot details", async () => {
			const del = createMockDb({
				allResults: {
					[S.delSnap]: [
						{ id: 1, forum_id: 5, author_id: 100 },
						{ id: 2, forum_id: 5, author_id: 101 },
					],
					"SELECT thread_id, author_id, COUNT": [],
				},
			});
			expect(
				(await batchDelete(actorReq("POST", "/batch-delete", { ids: [1, 2] }), envOf(del.db)))
					.status,
			).toBe(200);
			const delAudit = auditOf(del.calls);
			expect(delAudit?.params[2]).toBe("thread.batch_delete");
			expect(delAudit?.params[4]).toBeNull();
			expect(JSON.parse(delAudit?.params[5] as string)).toMatchObject({ ids: [1, 2], count: 2 });

			const move = createMockDb({
				firstResults: { "SELECT id FROM forums": { id: 10 } },
				allResults: {
					[S.moveSnap]: [
						makeD1ThreadRow({ id: 1, forum_id: 5, replies: 2 }),
						makeD1ThreadRow({ id: 2, forum_id: 7, replies: 3 }),
						makeD1ThreadRow({ id: 3, forum_id: 5, replies: 1 }),
					],
				},
			});
			expect(
				(
					await batchMove(
						actorReq("POST", "/batch-move", { ids: [1, 2, 3], forumId: 10 }),
						envOf(move.db),
					)
				).status,
			).toBe(200);
			const moveAudit = auditOf(move.calls);
			expect(moveAudit?.params[2]).toBe("thread.batch_move");
			expect(moveAudit?.params[4]).toBeNull();
			const moveDetails = JSON.parse(moveAudit?.params[5] as string);
			expect(moveDetails).toMatchObject({ ids: [1, 2, 3], count: 3, toForumId: 10 });
			expect(new Set(moveDetails.fromForumIds)).toEqual(new Set([5, 7]));
		});

		it.each([
			[
				"PATCH no-op",
				200,
				() => {
					const r = makeD1ThreadRow({ id: 42, sticky: 1 });
					const m = updateDb(r, r);
					return [m, update(actorReq("PATCH", "/42", { sticky: 1 }), envOf(m.db))] as const;
				},
			],
			[
				"PATCH 404",
				404,
				() => {
					const m = createMockDb();
					return [m, update(actorReq("PATCH", "/999", { sticky: 1 }), envOf(m.db))] as const;
				},
			],
			[
				"DELETE 404",
				404,
				() => {
					const m = createMockDb({ firstResults: { [S.all]: null } });
					return [m, remove(actorReq("DELETE", "/999"), envOf(m.db))] as const;
				},
			],
			[
				"batch-delete empty snapshot",
				200,
				() => {
					const m = createMockDb({ allResults: { [S.delSnap]: [] } });
					return [
						m,
						batchDelete(actorReq("POST", "/batch-delete", { ids: [999, 1000] }), envOf(m.db)),
					] as const;
				},
			],
			[
				"batch-move no-op",
				200,
				() => {
					const m = createMockDb({
						firstResults: { "SELECT id FROM forums": { id: 10 } },
						allResults: { [S.moveSnap]: [makeD1ThreadRow({ id: 1, forum_id: 10, replies: 2 })] },
					});
					return [
						m,
						batchMove(actorReq("POST", "/batch-move", { ids: [1], forumId: 10 }), envOf(m.db)),
					] as const;
				},
			],
		])("%s does not write an audit row", async (_label, status, run) => {
			const [mock, promise] = run();
			expect((await promise).status).toBe(status);
			expect(auditOf(mock.calls)).toBeUndefined();
		});
	});
});
