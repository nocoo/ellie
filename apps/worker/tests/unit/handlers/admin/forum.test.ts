import { describe, expect, it } from "vitest";
import {
	create,
	getById,
	list,
	merge,
	remove,
	reorder,
	update,
} from "../../../../src/handlers/admin/forum";
import { createMockDb, makeD1ForumRow, makeEnv } from "../../../helpers";

const BASE = "/api/admin/forums";
const S = {
	byId: "SELECT * FROM forums WHERE id",
	idOnly: "SELECT id FROM forums WHERE id",
	threadCnt: "SELECT COUNT(*) as cnt FROM threads",
	orderIds: "SELECT id, display_order FROM forums WHERE id IN",
} as const;

describe("admin forum handlers", () => {
	const envOf = (db: D1Database) => makeEnv({ DB: db });
	const req = (m: string, p = "", body?: unknown, extra?: Record<string, string>) =>
		new Request(`https://api.example.com${BASE}${p}`, {
			method: m,
			headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...extra },
			...(body !== undefined
				? { body: typeof body === "string" ? body : JSON.stringify(body) }
				: {}),
		});
	const actorReq = (m: string, p: string, body?: unknown) =>
		req(m, p, body, {
			"X-API-Key": "test-api-key",
			"Content-Type": "application/json",
			"X-Admin-Actor-Email": "alice@example.com",
			"X-Admin-Actor-Name": "Alice",
			"CF-Connecting-IP": "5.6.7.8",
		});
	const auditOf = (calls: { sql: string; params: unknown[] }[]) =>
		calls.find((c) => c.sql.includes("INSERT INTO admin_logs"));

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
		it("returns all forums mapped to camelCase and handles empty list", async () => {
			const { db } = createMockDb({
				allResults: {
					"SELECT * FROM forums": [
						makeD1ForumRow({
							id: 1,
							status: 1,
							name: "Visible",
							parent_id: 2,
							display_order: 3,
							last_thread_id: 99,
						}),
						makeD1ForumRow({ id: 2, status: 0, name: "Hidden" }),
					],
				},
			});
			const res = await list(req("GET"), envOf(db));
			const body = await res.json();
			expect(res.status).toBe(200);
			expect(body.data).toHaveLength(2);
			expect(body.data[0]).toMatchObject({
				name: "Visible",
				parentId: 2,
				displayOrder: 3,
				lastThreadId: 99,
			});
			expect(body.data[1].name).toBe("Hidden");

			const emptyRes = await list(req("GET"), envOf(createMockDb().db));
			expect(emptyRes.status).toBe(200);
			expect((await emptyRes.json()).data).toEqual([]);
		});
	});

	describe("getById", () => {
		it("returns forum by ID", async () => {
			const { db } = createMockDb({
				firstResults: { [S.byId]: makeD1ForumRow({ id: 42, name: "Test Forum" }) },
			});
			const res = await getById(req("GET", "/42"), envOf(db));
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({ id: 42, name: "Test Forum" });
		});

		it.each([
			["non-existent forum", "/999", 404, "FORUM_NOT_FOUND"],
			["invalid ID", "/abc", 400, "INVALID_REQUEST"],
		])("rejects %s", async (_label, path, status, code) => {
			await expectErr(await getById(req("GET", path), envOf(createMockDb().db)), status, { code });
		});
	});

	describe("create", () => {
		it("creates forum with all fields", async () => {
			const { db, calls } = createMockDb({
				runResults: { "INSERT INTO forums": { success: true, meta: { last_row_id: 123 } } },
				firstResults: {
					[S.idOnly]: { id: 0 },
					[S.byId]: makeD1ForumRow({ id: 123, name: "New Forum" }),
				},
			});
			const res = await create(
				req("POST", "", {
					name: "New Forum",
					description: "A new forum",
					type: "forum",
					parentId: 0,
					icon: "icon.png",
					displayOrder: 5,
					status: 1,
				}),
				envOf(db),
			);
			expect(res.status).toBe(201);
			expect((await res.json()).data.name).toBe("New Forum");
			expect(calls.find((c) => c.sql.includes("INSERT INTO forums"))).toBeDefined();
		});

		it("applies defaults and initializes counter columns via beforeCreate", async () => {
			const { db, calls } = createMockDb({
				runResults: { "INSERT INTO forums": { success: true, meta: { last_row_id: 456 } } },
				firstResults: {
					[S.byId]: makeD1ForumRow({ id: 456, name: "Minimal", type: "forum", parent_id: 0 }),
				},
			});
			const res = await create(req("POST", "", { name: "Minimal" }), envOf(db));
			expect(res.status).toBe(201);
			expect((await res.json()).data).toMatchObject({
				name: "Minimal",
				type: "forum",
				parentId: 0,
			});
			const sql = calls.find((c) => c.sql.includes("INSERT INTO forums"))?.sql;
			for (const col of ["threads", "posts", "last_thread_id", "last_post_at", "last_poster"]) {
				expect(sql).toContain(col);
			}
		});

		it.each([
			["missing name", {}, { code: "INVALID_BODY" }],
			["whitespace name", { name: "   " }, undefined],
			["name > 100 chars", { name: "a".repeat(101) }, undefined],
			["invalid type", { name: "Test", type: "invalid" }, { msg: "Invalid type" }],
			["invalid status", { name: "Test", status: 5 }, undefined],
			["missing parent", { name: "Test", parentId: 999 }, { msg: "Parent forum not found" }],
			["malformed JSON", "not json", { code: "INVALID_BODY" }],
		])("rejects %s", async (_label, payload, exp) => {
			const { db } = createMockDb({ firstResults: { [S.idOnly]: null } });
			await expectErr(await create(req("POST", "", payload), envOf(db)), 400, exp);
		});
	});

	describe("update", () => {
		it("updates partial fields", async () => {
			const { db, calls } = createMockDb({
				firstResults: { [S.byId]: makeD1ForumRow({ id: 42, name: "Updated Name" }) },
			});
			const res = await update(req("PATCH", "/42", { name: "Updated Name", status: 0 }), envOf(db));
			expect(res.status).toBe(200);
			expect((await res.json()).data.name).toBe("Updated Name");
			const sql = calls.find((c) => c.sql.includes("UPDATE forums"))?.sql;
			expect(sql).toContain("name = ?");
			expect(sql).toContain("status = ?");
		});

		it.each([
			["description", { description: "updated" }, "description = ?"],
			["icon", { icon: "new-icon.png" }, "icon = ?"],
			["displayOrder", { displayOrder: 5 }, "display_order = ?"],
			["parentId", { parentId: 2 }, "parent_id = ?"],
			["type", { type: "sub" }, "type = ?"],
			["visibility", { visibility: "members" }, "visibility = ?"],
			["moderators", { moderators: "alice,bob" }, "moderators = ?"],
			["moderatorIds", { moderatorIds: "1,2,3" }, "moderator_ids = ?"],
			["empty moderatorIds", { moderatorIds: "" }, "moderator_ids = ?"],
		])("updates %s field", async (_label, payload, expectedClause) => {
			const { db, calls } = createMockDb({
				firstResults: { [S.byId]: makeD1ForumRow({ id: 42 }) },
			});
			expect((await update(req("PATCH", "/42", payload), envOf(db))).status).toBe(200);
			expect(calls.find((c) => c.sql.includes("UPDATE forums SET"))?.sql).toContain(expectedClause);
		});

		it.each([
			["empty body", "/42", {}, { msg: "At least one field must be provided" }],
			["invalid type", "/42", { type: "bad" }, undefined],
			["empty name", "/42", { name: "" }, undefined],
			[
				"name > 100 chars",
				"/42",
				{ name: "a".repeat(101) },
				{ msg: "name must be at most 100 characters" },
			],
			["invalid status", "/42", { status: 9 }, { msg: "status must be 0 or 1" }],
			["invalid visibility", "/42", { visibility: "secret" }, undefined],
			["non-string moderators", "/42", { moderators: 123 }, undefined],
			["invalid moderatorIds", "/42", { moderatorIds: "abc,def" }, undefined],
			["non-numeric ID", "/abc", { name: "Test" }, { msg: "Invalid forum ID" }],
			["malformed JSON", "/42", "not json", { code: "INVALID_BODY" }],
		])("rejects %s", async (_label, path, payload, exp) => {
			const { db } = createMockDb({ firstResults: { [S.byId]: makeD1ForumRow({ id: 42 }) } });
			await expectErr(await update(req("PATCH", path, payload), envOf(db)), 400, exp);
		});

		it("returns 404 for non-existent forum", async () => {
			expect(
				(await update(req("PATCH", "/999", { name: "New" }), envOf(createMockDb().db))).status,
			).toBe(404);
		});
	});

	describe("remove", () => {
		it("deletes forum with no threads", async () => {
			const { db, calls } = createMockDb({
				firstResults: { [S.byId]: makeD1ForumRow({ id: 42 }), [S.threadCnt]: { cnt: 0 } },
			});
			const res = await remove(req("DELETE", "/42"), envOf(db));
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({ deleted: true, id: 42 });
			expect(calls.find((c) => c.sql.includes("DELETE FROM forums"))).toBeDefined();
		});

		it("returns 409 FORUM_HAS_THREADS with CORS headers when forum has threads", async () => {
			const { db } = createMockDb({
				firstResults: { [S.byId]: makeD1ForumRow({ id: 42 }), [S.threadCnt]: { cnt: 5 } },
			});
			const res = await remove(
				req("DELETE", "/42", undefined, { Origin: "http://localhost:3000" }),
				envOf(db),
			);
			expect(res.status).toBe(409);
			expect(res.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:3000");
			const body = await res.json();
			expect(body.error.code).toBe("FORUM_HAS_THREADS");
			expect(body.error.details.threadCount).toBe(5);
		});

		it.each([
			["non-existent forum", "/999", 404],
			["invalid ID", "/abc", 400],
		])("rejects %s", async (_label, path, status) => {
			expect((await remove(req("DELETE", path), envOf(createMockDb().db))).status).toBe(status);
		});
	});

	describe("merge", () => {
		it("merges source forum into target in one atomic batch", async () => {
			const { db, batchCalls } = createMockDb({
				firstResults: {
					[S.byId]: makeD1ForumRow({ id: 10 }),
					[S.idOnly]: { id: 20 },
					"SELECT COUNT(*) as cnt FROM posts": { cnt: 15 },
				},
				allResults: {
					"SELECT id, sticky FROM threads WHERE forum_id": [
						{ id: 1, sticky: 0 },
						{ id: 2, sticky: 0 },
						{ id: 3, sticky: 0 },
					],
				},
			});
			const res = await merge(req("POST", "/10/merge", { targetForumId: 20 }), envOf(db));
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({
				merged: true,
				sourceForumId: 10,
				targetForumId: 20,
				threadsMoved: 3,
				postsMoved: 15,
			});
			expect(batchCalls).toHaveLength(1);
		});

		it.each([
			["missing targetForumId", "/10/merge", {}, {}, 400, { msg: "targetForumId is required" }],
			[
				"non-numeric target",
				"/10/merge",
				{ targetForumId: "abc" },
				{},
				400,
				{ msg: "targetForumId is required" },
			],
			[
				"self-merge",
				"/10/merge",
				{ targetForumId: 10 },
				{},
				400,
				{ msg: "Cannot merge a forum into itself" },
			],
			[
				"missing source",
				"/999/merge",
				{ targetForumId: 20 },
				{ [S.byId]: null },
				404,
				{ code: "FORUM_NOT_FOUND" },
			],
			[
				"missing target",
				"/10/merge",
				{ targetForumId: 20 },
				{ [S.byId]: makeD1ForumRow({ id: 10 }), [S.idOnly]: null },
				400,
				{ msg: "Target forum not found" },
			],
			[
				"invalid source ID",
				"/abc/merge",
				{ targetForumId: 20 },
				{},
				400,
				{ msg: "Invalid forum ID" },
			],
			["malformed JSON", "/10/merge", "not json", {}, 400, { msg: "Invalid JSON body" }],
		])("rejects %s", async (_label, path, payload, firstResults, status, exp) => {
			const { db } = createMockDb({ firstResults });
			await expectErr(await merge(req("POST", path, payload), envOf(db)), status, exp);
		});
	});

	describe("reorder", () => {
		it("batch reorders forums", async () => {
			const { db, batchCalls } = createMockDb();
			const res = await reorder(
				req("POST", "/reorder", {
					orders: [
						{ id: 1, displayOrder: 0 },
						{ id: 2, displayOrder: 1 },
						{ id: 3, displayOrder: 2 },
					],
				}),
				envOf(db),
			);
			expect(res.status).toBe(200);
			expect((await res.json()).data).toMatchObject({ updated: true, count: 3 });
			expect(batchCalls).toHaveLength(1);
		});

		it.each([
			["empty orders", { orders: [] }, { msg: "orders must be a non-empty array" }],
			["missing orders", {}, { msg: "orders must be a non-empty array" }],
			[
				"invalid shape",
				{ orders: [{ id: "abc", displayOrder: 0 }] },
				{ msg: "Each order must have numeric id and displayOrder" },
			],
			["missing displayOrder", { orders: [{ id: 1 }] }, undefined],
			[
				"over 200 items",
				{ orders: Array.from({ length: 201 }, (_, i) => ({ id: i + 1, displayOrder: i })) },
				{ code: "BATCH_LIMIT_EXCEEDED" },
			],
			["malformed JSON", "not json", { msg: "Invalid JSON body" }],
		])("rejects %s", async (_label, payload, exp) => {
			await expectErr(
				await reorder(req("POST", "/reorder", payload), envOf(createMockDb().db)),
				400,
				exp,
			);
		});
	});

	describe("F3-c audit instrumentation", () => {
		it("POST and PATCH write length-only description audit rows without leaking raw text", async () => {
			const cr = createMockDb({
				firstResults: { [S.byId]: makeD1ForumRow({ id: 99, name: "New Forum" }) },
				runResults: {
					"INSERT INTO forums": { success: true, meta: { last_row_id: 99, changes: 1 } },
				},
			});
			expect(
				(
					await create(
						actorReq("POST", "", {
							name: "New Forum",
							type: "forum",
							description: "long description text",
						}),
						envOf(cr.db),
					)
				).status,
			).toBe(201);
			const crAudit = auditOf(cr.calls);
			expect(crAudit?.params.slice(2, 5)).toEqual(["forum.create", "forum", 99]);
			const crDetails = JSON.parse(crAudit?.params[5] as string);
			expect(crDetails).toMatchObject({
				name: "New Forum",
				descriptionLength: "long description text".length,
			});
			expect(JSON.stringify(crDetails)).not.toContain("long description text");

			const up = createMockDb({
				firstResults: {
					[S.byId]: makeD1ForumRow({ id: 5, description: "old desc" }),
					"SELECT id, parent_id, name, description": makeD1ForumRow({
						id: 5,
						description: "much longer new desc",
					}),
				},
			});
			expect(
				(
					await update(
						actorReq("PATCH", "/5", { description: "much longer new desc" }),
						envOf(up.db),
					)
				).status,
			).toBe(200);
			const upDetails = JSON.parse(auditOf(up.calls)?.params[5] as string);
			expect(upDetails).toMatchObject({
				changedFields: ["description"],
				descriptionLengthBefore: "old desc".length,
				descriptionLengthAfter: "much longer new desc".length,
			});
			expect(upDetails.before).toBeUndefined();
			expect(JSON.stringify(upDetails)).not.toContain("much longer new desc");
		});

		it("DELETE, merge, and reorder write expected audit rows", async () => {
			const del = createMockDb({
				firstResults: {
					[S.byId]: makeD1ForumRow({ id: 7, name: "Doomed" }),
					[S.threadCnt]: { cnt: 0 },
				},
			});
			expect((await remove(actorReq("DELETE", "/7"), envOf(del.db))).status).toBe(200);
			const delAudit = auditOf(del.calls);
			expect(delAudit?.params[2]).toBe("forum.delete");
			expect(delAudit?.params[4]).toBe(7);
			expect(JSON.parse(delAudit?.params[5] as string).name).toBe("Doomed");

			const mg = createMockDb({
				firstResults: {
					[S.byId]: makeD1ForumRow({ id: 3 }),
					[S.idOnly]: { id: 4 },
					"SELECT COUNT(*) as cnt FROM posts": { cnt: 10 },
				},
				allResults: {
					"SELECT id, sticky FROM threads WHERE forum_id": [
						{ id: 1, sticky: 0 },
						{ id: 2, sticky: 0 },
					],
				},
			});
			expect(
				(await merge(actorReq("POST", "/3/merge", { targetForumId: 4 }), envOf(mg.db))).status,
			).toBe(200);
			const mgAudit = auditOf(mg.calls);
			expect(mgAudit?.params[2]).toBe("forum.merge");
			expect(mgAudit?.params[4]).toBe(3);
			expect(JSON.parse(mgAudit?.params[5] as string)).toMatchObject({
				sourceForumId: 3,
				targetForumId: 4,
				threadsMoved: 2,
				postsMoved: 10,
				actorEmail: "alice@example.com",
			});

			const ro = createMockDb({
				allResults: {
					[S.orderIds]: [
						{ id: 1, display_order: 10 },
						{ id: 2, display_order: 20 },
					],
				},
			});
			expect(
				(
					await reorder(
						actorReq("POST", "/reorder", {
							orders: [
								{ id: 1, displayOrder: 11 },
								{ id: 2, displayOrder: 20 },
								{ id: 99, displayOrder: 30 },
							],
						}),
						envOf(ro.db),
					)
				).status,
			).toBe(200);
			const roAudit = auditOf(ro.calls);
			expect(roAudit?.params[2]).toBe("forum.reorder");
			expect(roAudit?.params[4]).toBeNull();
			expect(JSON.parse(roAudit?.params[5] as string)).toMatchObject({
				count: 1,
				orders: [{ id: 1, before: 10, after: 11 }],
			});
		});

		it.each([
			[
				"PATCH no-op",
				200,
				() => {
					const same = makeD1ForumRow({ id: 5, name: "Same" });
					const m = createMockDb({
						firstResults: { [S.byId]: same, "SELECT id, parent_id": same },
					});
					return [m, update(actorReq("PATCH", "/5", { name: "Same" }), envOf(m.db))] as const;
				},
			],
			[
				"DELETE refused",
				409,
				() => {
					const m = createMockDb({
						firstResults: { [S.byId]: makeD1ForumRow({ id: 7 }), [S.threadCnt]: { cnt: 5 } },
					});
					return [m, remove(actorReq("DELETE", "/7"), envOf(m.db))] as const;
				},
			],
			[
				"reorder no-op",
				200,
				() => {
					const m = createMockDb({
						allResults: {
							[S.orderIds]: [
								{ id: 1, display_order: 10 },
								{ id: 2, display_order: 20 },
							],
						},
					});
					return [
						m,
						reorder(
							actorReq("POST", "/reorder", {
								orders: [
									{ id: 1, displayOrder: 10 },
									{ id: 2, displayOrder: 20 },
								],
							}),
							envOf(m.db),
						),
					] as const;
				},
			],
			[
				"reorder all-missing",
				200,
				() => {
					const m = createMockDb({ allResults: { [S.orderIds]: [] } });
					return [
						m,
						reorder(
							actorReq("POST", "/reorder", { orders: [{ id: 999, displayOrder: 1 }] }),
							envOf(m.db),
						),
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
