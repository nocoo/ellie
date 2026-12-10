import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../src/lib/cache/invalidate", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../../../src/lib/cache/invalidate")>();
	return {
		...actual,
		bumpForumTreeGen: vi.fn(async () => "g"),
		bumpThreadListGen: vi.fn(async () => "g"),
	};
});

vi.mock("../../../../src/lib/adminLog", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../../../src/lib/adminLog")>();
	return {
		...actual,
		writeAdminLog: vi.fn(async () => {}),
	};
});

import {
	create,
	list,
	remove,
	reorder,
	update,
	updateConfig,
} from "../../../../src/handlers/admin/forumThreadType";
import { writeAdminLog } from "../../../../src/lib/adminLog";
import { bumpForumTreeGen, bumpThreadListGen } from "../../../../src/lib/cache/invalidate";
import { createMockDb, makeEnv } from "../../../helpers";

const mockTree = bumpForumTreeGen as ReturnType<typeof vi.fn>;
const mockList = bumpThreadListGen as ReturnType<typeof vi.fn>;
const mockAudit = writeAdminLog as ReturnType<typeof vi.fn>;
const envOf = (db: D1Database) => makeEnv({ DB: db });

const P = {
	types: (id: number | string = 1) => `/api/admin/forums/${id}/thread-types`,
	cfg: (id: number | string = 1) => `/api/admin/forums/${id}/thread-types-config`,
	reord: (id: number | string = 1) => `/api/admin/forums/${id}/thread-types/reorder`,
	item: (id: number | string = 11) => `/api/admin/forum-thread-types/${id}`,
};

const S = {
	forum: "FROM forums WHERE id",
	typeById: "FROM forum_thread_types WHERE id",
	typeByForum: "FROM forum_thread_types WHERE forum_id",
	reRead: "forum_thread_types WHERE id = ?",
	insert: "INSERT INTO forum_thread_types",
	rewrite: "UPDATE forum_thread_types SET source_typeid",
	cntThreads: "COUNT(*) as cnt FROM threads",
} as const;

const gateRow = (
	o: { id?: number; enabled?: number; required?: number; listable?: number; prefix?: number } = {},
): Record<string, unknown> => ({
	id: o.id ?? 1,
	thread_types_enabled: o.enabled ?? 1,
	thread_types_required: o.required ?? 0,
	thread_types_listable: o.listable ?? 0,
	thread_types_prefix: o.prefix ?? 0,
});

const typeRow = (o: Partial<Record<string, unknown>> = {}): Record<string, unknown> => ({
	id: 100,
	forum_id: 1,
	source_typeid: 0,
	name: "Question",
	display_order: 0,
	icon: "",
	enabled: 1,
	moderator_only: 0,
	...o,
});

const req = (method: string, path: string, body?: string | Record<string, unknown>) =>
	new Request(`https://api.example.com${path}`, {
		method,
		headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
		body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
	});

function mockSequentialFirst(db: D1Database, sqlNeedle: string, rows: Record<string, unknown>[]) {
	let idx = 0;
	const origPrepare = db.prepare;
	(db as unknown as { prepare: typeof origPrepare }).prepare = ((sql: string) => {
		const stmt = origPrepare.call(db, sql) as ReturnType<typeof origPrepare>;
		if (sql.includes(sqlNeedle)) {
			const origBind = stmt.bind.bind(stmt);
			stmt.bind = ((...args: unknown[]) => {
				const ret = origBind(...args);
				ret.first = vi.fn(async () => rows[Math.min(idx++, rows.length - 1)] ?? null);
				return ret;
			}) as typeof stmt.bind;
		}
		return stmt;
	}) as typeof origPrepare;
}

beforeEach(() => {
	vi.clearAllMocks();
});

describe("thread type writes must be confirmed before cache invalidation", () => {
	it.each([
		["create", create, "POST", P.types(), { name: "New" }, S.insert, 0],
		["create identity rewrite", create, "POST", P.types(), { name: "New" }, S.rewrite, 0],
		[
			"edit",
			update,
			"PATCH",
			P.item(100),
			{ name: "Renamed" },
			"UPDATE forum_thread_types SET name",
			0,
		],
		[
			"soft delete",
			remove,
			"DELETE",
			P.item(100),
			undefined,
			"UPDATE forum_thread_types SET enabled",
			1,
		],
		["hard delete", remove, "DELETE", P.item(100), undefined, "DELETE FROM forum_thread_types", 0],
		["config", updateConfig, "PATCH", P.cfg(), { listable: true }, "UPDATE forums SET", 0],
	] as const)(
		"does not publish a failed %s",
		async (_name, handler, m, path, body, failedSql, refs) => {
			const { db } = createMockDb({
				firstResults: {
					[S.forum]: gateRow(),
					"FROM forum_thread_types": typeRow(),
					"SELECT COUNT(*)": { cnt: refs },
				},
				runResults: {
					[S.insert]: { success: true, meta: { changes: 1, last_row_id: 100 } },
					[failedSql]: { success: false, meta: { changes: 1, last_row_id: 100 } },
				},
			});
			const env = envOf(db);
			await expect(handler(req(m, path, body), env)).rejects.toThrow("not confirmed");
			expect(mockTree).not.toHaveBeenCalled();
			expect(mockList).not.toHaveBeenCalled();
			expect(mockAudit).not.toHaveBeenCalled();
			expect(env.KV.delete).not.toHaveBeenCalled();
		},
	);

	it.each([{ results: [] }, { results: [{ success: false, results: [], meta: {} }] }])(
		"refuses an unconfirmed reorder batch %#",
		async ({ results }) => {
			const { db } = createMockDb({
				firstResults: { [S.forum]: gateRow() },
				allResults: { "FROM forum_thread_types": [{ id: 100 }] },
			});
			vi.spyOn(db, "batch").mockResolvedValue(results as D1Result[]);
			const env = envOf(db);
			await expect(reorder(req("POST", P.reord(), { ids: [100] }), env)).rejects.toThrow(
				"not confirmed",
			);
			expect(mockTree).not.toHaveBeenCalled();
			expect(mockList).not.toHaveBeenCalled();
			expect(mockAudit).not.toHaveBeenCalled();
			expect(env.KV.delete).not.toHaveBeenCalled();
		},
	);
});

describe("admin/forumThreadType.list", () => {
	it("returns config + admin DTOs including sourceTypeid + tombstones", async () => {
		const { db } = createMockDb({
			firstResults: { [S.forum]: gateRow({ enabled: 1, required: 1, listable: 1, prefix: 0 }) },
			allResults: {
				"FROM forum_thread_types": [
					typeRow({ id: 11, source_typeid: 7, name: "Q", display_order: 1 }),
					typeRow({ id: 12, source_typeid: 0, name: "old", enabled: 0 }),
				],
			},
		});
		const res = await list(req("GET", P.types()), envOf(db));
		expect(res.status).toBe(200);
		const body = await res.json<{ data: { forumId: number; config: object; types: object[] } }>();
		expect(body.data.forumId).toBe(1);
		expect(body.data.config).toMatchObject({ enabled: true, required: true });
		expect(body.data.types).toHaveLength(2);
		expect(body.data.types[0]).toMatchObject({ id: 11, sourceTypeid: 7, enabled: true });
		expect(body.data.types[1]).toMatchObject({ id: 12, sourceTypeid: 0, enabled: false });
	});

	it.each([
		["missing forum", P.types(9), 404],
		["non-numeric forum id", P.types("abc"), 400],
	])("rejects %s", async (_label, path, status) => {
		expect(
			(await list(req("GET", path), envOf(createMockDb({ firstResults: {} }).db))).status,
		).toBe(status);
	});
});

describe("admin/forumThreadType.create", () => {
	it("inserts row, rewrites source_typeid=newId, bumps caches, and emits audit", async () => {
		const { db, calls } = createMockDb({
			firstResults: {
				[S.forum]: gateRow(),
				[S.reRead]: typeRow({
					id: 100,
					source_typeid: 100,
					name: "X",
					display_order: 2,
					moderator_only: 1,
				}),
			},
			runResults: { [S.insert]: { success: true, meta: { last_row_id: 100, changes: 1 } } },
		});
		const res = await create(
			req("POST", P.types(), { name: "X", displayOrder: 2, moderatorOnly: true }),
			envOf(db),
		);
		expect(res.status).toBe(201);
		expect((await res.json<{ data: object }>()).data).toMatchObject({ id: 100, sourceTypeid: 100 });
		expect(calls.find((c) => c.sql.includes(S.insert))?.params).toEqual([1, 0, "X", 2, "", 1]);
		expect(calls.find((c) => c.sql.includes(S.rewrite))?.params).toEqual([100, 100]);
		expect(mockTree).toHaveBeenCalledTimes(1);
		expect(mockList).toHaveBeenCalledWith(expect.anything(), 1);
		expect(mockAudit).toHaveBeenCalledTimes(1);
		expect(mockAudit.mock.calls[0]?.[2]).toMatchObject({
			action: "thread_type.create",
			targetType: "forum_thread_type",
			targetId: 100,
			details: expect.objectContaining({
				forumId: 1,
				threadTypeId: 100,
				sourceTypeid: 100,
				name: "X",
				displayOrder: 2,
				moderatorOnly: true,
				iconLength: 0,
			}),
		});
	});

	it("keeps explicit non-zero sourceTypeid without placeholder rewrite", async () => {
		const { db, calls } = createMockDb({
			firstResults: {
				[S.forum]: gateRow(),
				"WHERE forum_id = ? AND source_typeid": null,
				[S.reRead]: typeRow({ id: 100, source_typeid: 7, name: "X" }),
			},
			runResults: { [S.insert]: { success: true, meta: { last_row_id: 100, changes: 1 } } },
		});
		const res = await create(req("POST", P.types(), { name: "X", sourceTypeid: 7 }), envOf(db));
		expect(res.status).toBe(201);
		expect(calls.find((c) => c.sql.includes(S.insert))?.params).toEqual([1, 7, "X", 0, "", 0]);
		expect(calls.find((c) => c.sql.includes(S.rewrite))).toBeUndefined();
		expect(mockAudit.mock.calls[0]?.[2]).toMatchObject({
			action: "thread_type.create",
			details: expect.objectContaining({ sourceTypeid: 7, moderatorOnly: false, iconLength: 0 }),
		});
	});

	it("two consecutive default creates in same forum each get unique source_typeid", async () => {
		const ids = [101, 102];
		let n = 0;
		const { db, calls } = createMockDb({
			firstResults: { [S.forum]: gateRow(), [S.reRead]: typeRow({ id: 999, source_typeid: 999 }) },
			runResults: { [S.insert]: { success: true, meta: { last_row_id: 0, changes: 1 } } },
		});
		const origPrepare = db.prepare;
		(db as unknown as { prepare: typeof origPrepare }).prepare = ((sql: string) => {
			const stmt = origPrepare.call(db, sql) as ReturnType<typeof origPrepare>;
			if (sql.includes(S.insert)) {
				const origBind = stmt.bind.bind(stmt);
				stmt.bind = ((...args: unknown[]) => {
					const ret = origBind(...args);
					const id = ids[n++] ?? 0;
					ret.run = vi.fn(async () => ({ success: true, meta: { last_row_id: id } }));
					return ret;
				}) as typeof stmt.bind;
			}
			return stmt;
		}) as typeof origPrepare;

		await create(req("POST", P.types(), { name: "A" }), envOf(db));
		await create(req("POST", P.types(), { name: "B" }), envOf(db));
		expect(calls.filter((c) => c.sql.includes(S.rewrite)).map((u) => u.params)).toEqual([
			[101, 101],
			[102, 102],
		]);
	});

	it.each([
		["missing forum", P.types(9), { name: "Q" }, {}, 404],
		[
			"duplicate sourceTypeid",
			P.types(),
			{ name: "X", sourceTypeid: 7 },
			{ [S.forum]: gateRow(), "WHERE forum_id = ? AND source_typeid": { id: 50 } },
			409,
		],
	])("rejects %s", async (_label, path, body, firstResults, status) => {
		expect(
			(await create(req("POST", path, body), envOf(createMockDb({ firstResults }).db))).status,
		).toBe(status);
		expect(mockAudit).not.toHaveBeenCalled();
	});

	it.each([
		["empty name", P.types(), { name: "" }],
		["invalid JSON", P.types(), "{not-json"],
		["non-numeric forum id", P.types("abc"), { name: "X" }],
		["non-string name", P.types(), { name: 42 }],
		["oversized name", P.types(), { name: "a".repeat(101) }],
		["negative displayOrder", P.types(), { name: "X", displayOrder: -1 }],
		["non-string icon", P.types(), { name: "X", icon: 5 }],
		["oversized icon", P.types(), { name: "X", icon: "a".repeat(201) }],
		["non-boolean moderatorOnly", P.types(), { name: "X", moderatorOnly: "yes" }],
		["negative sourceTypeid", P.types(), { name: "X", sourceTypeid: -1 }],
		["unknown field", P.types(), { name: "X", bogus: 1 }, /Unknown field/],
	])("rejects %s (400) without auditing", async (_label, path, body, msgRe) => {
		const res = await create(req("POST", path, body), envOf(createMockDb({}).db));
		expect(res.status).toBe(400);
		if (msgRe) {
			const json = await res.json<{ error: { details?: { message?: string } } }>();
			expect(json.error.details?.message).toMatch(msgRe);
		}
		expect(mockAudit).not.toHaveBeenCalled();
	});

	it.each([
		["missing last_row_id", { success: true, meta: {} }],
		["null re-read", { success: true, meta: { last_row_id: 100, changes: 1 } }],
	])("returns 500 on %s", async (_label, insertRun) => {
		const { db } = createMockDb({
			firstResults: { [S.forum]: gateRow() },
			runResults: { [S.insert]: insertRun },
		});
		expect((await create(req("POST", P.types(), { name: "X" }), envOf(db))).status).toBe(500);
	});
});

describe("admin/forumThreadType.update", () => {
	it.each([
		["name change", { name: "old" }, { name: "new" }, true, true, true],
		["displayOrder change", { display_order: 0 }, { displayOrder: 5 }, true, true, true],
		["enabled toggle", { enabled: 1 }, { enabled: false }, true, true, true],
		["icon-only change", { icon: "" }, { icon: "https://example.com/i.png" }, true, false, true],
		["moderatorOnly toggle", { moderator_only: 0 }, { moderatorOnly: true }, true, false, true],
		["no-op same name", { name: "x" }, { name: "x" }, false, false, false],
		["empty body", { name: "x" }, {}, false, false, false],
	])("%s cache/write behavior", async (_label, initial, patch, tree, listBump, wrote) => {
		const { db, calls } = createMockDb({
			firstResults: { [S.typeById]: typeRow({ id: 11, ...initial }) },
		});
		expect((await update(req("PATCH", P.item(), patch), envOf(db))).status).toBe(200);
		if (tree) expect(mockTree).toHaveBeenCalledTimes(1);
		else expect(mockTree).not.toHaveBeenCalled();
		if (listBump) expect(mockList).toHaveBeenCalledWith(expect.anything(), 1);
		else expect(mockList).not.toHaveBeenCalled();
		if (!wrote) {
			expect(calls.find((c) => c.sql.includes("UPDATE forum_thread_types SET"))).toBeUndefined();
			expect(mockAudit).not.toHaveBeenCalled();
		}
	});

	it("emits thread_type.update with changedFields/before/after diff", async () => {
		const { db } = createMockDb();
		mockSequentialFirst(db, S.typeById, [
			typeRow({ id: 11, forum_id: 1, source_typeid: 7, name: "old" }),
			typeRow({ id: 11, forum_id: 1, source_typeid: 7, name: "new" }),
		]);
		expect((await update(req("PATCH", P.item(), { name: "new" }), envOf(db))).status).toBe(200);
		expect(mockAudit).toHaveBeenCalledTimes(1);
		expect(mockAudit.mock.calls[0]?.[2]).toMatchObject({
			action: "thread_type.update",
			targetType: "forum_thread_type",
			targetId: 11,
			details: expect.objectContaining({
				forumId: 1,
				threadTypeId: 11,
				sourceTypeid: 7,
				changedFields: ["name"],
				before: { name: "old" },
				after: { name: "new" },
			}),
		});
	});

	it("returns 404 without auditing when row missing", async () => {
		const res = await update(
			req("PATCH", P.item(99), { name: "x" }),
			envOf(createMockDb({ firstResults: {} }).db),
		);
		expect(res.status).toBe(404);
		expect(mockAudit).not.toHaveBeenCalled();
	});

	it.each([
		["invalid JSON", P.item(), "{nope"],
		["non-numeric id", P.item("abc"), { name: "x" }],
		["negative displayOrder", P.item(), { displayOrder: -1 }],
		["non-string icon", P.item(), { icon: 5 }],
		["non-boolean moderatorOnly", P.item(), { moderatorOnly: "no" }],
		["non-boolean enabled", P.item(), { enabled: "yes" }],
		["empty name", P.item(), { name: "" }],
		["sourceTypeid", P.item(), { sourceTypeid: 99 }, /Unknown field: sourceTypeid/],
		["unknown field", P.item(), { bogus: true }, /Unknown field/],
	])("rejects %s (400)", async (_label, path, body, msgRe) => {
		const { db } = createMockDb({ firstResults: { [S.typeById]: typeRow({ id: 11 }) } });
		const res = await update(req("PATCH", path, body), envOf(db));
		expect(res.status).toBe(400);
		if (msgRe) {
			const json = await res.json<{ error: { details?: { message?: string } } }>();
			expect(json.error.details?.message).toMatch(msgRe);
		}
	});
});

describe("admin/forumThreadType.remove", () => {
	it("hard-deletes unreferenced row, bumps caches, and audits hard_delete", async () => {
		const { db, calls } = createMockDb({
			firstResults: {
				[S.typeById]: typeRow({ id: 11, source_typeid: 7, name: "Q" }),
				[S.cntThreads]: { cnt: 0 },
			},
		});
		const res = await remove(req("DELETE", P.item()), envOf(db));
		expect(res.status).toBe(200);
		expect((await res.json<{ data: object }>()).data).toMatchObject({
			deleted: true,
			softDisabled: false,
		});
		expect(calls.find((c) => c.sql.includes("DELETE FROM forum_thread_types"))).toBeDefined();
		expect(mockTree).toHaveBeenCalledTimes(1);
		expect(mockList).toHaveBeenCalledWith(expect.anything(), 1);
		expect(mockAudit.mock.calls[0]?.[2]).toMatchObject({
			action: "thread_type.delete",
			targetType: "forum_thread_type",
			targetId: 11,
			details: expect.objectContaining({
				forumId: 1,
				threadTypeId: 11,
				sourceTypeid: 7,
				name: "Q",
				mode: "hard_delete",
				mutated: true,
				threadCount: 0,
			}),
		});
	});

	it("soft-disables referenced enabled row, bumps caches, and audits soft_disable", async () => {
		const { db, calls } = createMockDb({
			firstResults: {
				[S.typeById]: typeRow({ id: 11, source_typeid: 7, name: "Q", enabled: 1 }),
				[S.cntThreads]: { cnt: 42 },
			},
		});
		const res = await remove(req("DELETE", P.item()), envOf(db));
		expect(res.status).toBe(200);
		expect((await res.json<{ data: object }>()).data).toMatchObject({
			deleted: false,
			softDisabled: true,
			threadCount: 42,
		});
		expect(
			calls.find((c) => c.sql.includes("UPDATE forum_thread_types SET enabled = 0")),
		).toBeDefined();
		expect(calls.find((c) => c.sql.includes("DELETE FROM forum_thread_types"))).toBeUndefined();
		expect(mockTree).toHaveBeenCalledTimes(1);
		expect(mockList).toHaveBeenCalledWith(expect.anything(), 1);
		expect(mockAudit.mock.calls[0]?.[2]).toMatchObject({
			action: "thread_type.delete",
			targetType: "forum_thread_type",
			targetId: 11,
			details: expect.objectContaining({
				forumId: 1,
				threadTypeId: 11,
				sourceTypeid: 7,
				mode: "soft_disable",
				mutated: true,
				threadCount: 42,
			}),
		});
	});

	it("already-disabled referenced row skips UPDATE and cache bump but audits mutated=false", async () => {
		const { db, calls } = createMockDb({
			firstResults: {
				[S.typeById]: typeRow({ id: 11, source_typeid: 7, enabled: 0 }),
				[S.cntThreads]: { cnt: 5 },
			},
		});
		expect((await remove(req("DELETE", P.item()), envOf(db))).status).toBe(200);
		expect(
			calls.find((c) => c.sql.includes("UPDATE forum_thread_types SET enabled = 0")),
		).toBeUndefined();
		expect(mockTree).not.toHaveBeenCalled();
		expect(mockList).not.toHaveBeenCalled();
		expect(mockAudit).toHaveBeenCalledTimes(1);
		expect(mockAudit.mock.calls[0]?.[2]?.details).toMatchObject({
			mode: "soft_disable",
			mutated: false,
		});
	});

	it.each([
		["missing row", P.item(99), 404],
		["non-numeric id", P.item("abc"), 400],
	])("rejects %s", async (_label, path, status) => {
		expect(
			(await remove(req("DELETE", path), envOf(createMockDb({ firstResults: {} }).db))).status,
		).toBe(status);
	});
});

describe("admin/forumThreadType.reorder (full-set semantics)", () => {
	it("writes dense display_order 0..N-1 in one batch, bumps caches, and audits", async () => {
		const { db, calls, batchCalls } = createMockDb({
			allResults: { [S.typeByForum]: [{ id: 11 }, { id: 22 }, { id: 33 }] },
		});
		expect((await reorder(req("PATCH", P.reord(), { ids: [22, 33, 11] }), envOf(db))).status).toBe(
			200,
		);
		expect(batchCalls).toHaveLength(1);
		const updates = calls.filter((c) =>
			c.sql.includes("UPDATE forum_thread_types SET display_order"),
		);
		expect(updates.map((u) => u.params)).toEqual([
			[0, 22],
			[1, 33],
			[2, 11],
		]);
		expect(mockTree).toHaveBeenCalledTimes(1);
		expect(mockList).toHaveBeenCalledWith(expect.anything(), 1);
		expect(mockAudit.mock.calls[0]?.[2]).toMatchObject({
			action: "thread_type.reorder",
			targetType: "forum",
			targetId: 1,
			details: expect.objectContaining({ forumId: 1, count: 3, orderedIds: [22, 33, 11] }),
		});
	});

	const c2 = [{ id: 11 }, { id: 22 }];
	const c3 = [...c2, { id: 33 }];

	it.each([
		["empty array", P.reord(), { ids: [] }, []],
		["partial payload", P.reord(), { ids: [22, 11] }, c3, { msg: /got 2.*expected 3/ }],
		["extra id", P.reord(), { ids: [11, 22, 33] }, c2],
		["duplicate ids", P.reord(), { ids: [11, 22, 11] }, [], { msg: /Duplicate id/ }],
		["foreign id", P.reord(), { ids: [11, 99] }, c2, { code: "THREAD_TYPE_FORUM_MISMATCH" }],
		["invalid JSON", P.reord(), "{nope", []],
		["non-numeric forum id", P.reord("abc"), { ids: [1] }, []],
		["non-positive-integer id", P.reord(), { ids: ["x"] }, []],
		["zero id", P.reord(), { ids: [0] }, []],
		["non-array ids", P.reord(), { ids: "nope" }, []],
		[
			"over MAX_REORDER_ITEMS",
			P.reord(),
			{ ids: Array.from({ length: 201 }, (_, i) => i + 1) },
			[],
			{ code: "BATCH_LIMIT_EXCEEDED" },
		],
	])("rejects %s (400) without bumping or auditing", async (_label, path, body, canonical, exp) => {
		const { db } = createMockDb({ allResults: { [S.typeByForum]: canonical } });
		const res = await reorder(req("PATCH", path, body), envOf(db));
		expect(res.status).toBe(400);
		if (exp) {
			const json = await res.json<{ error: { code: string; details?: { message?: string } } }>();
			if (exp.code) expect(json.error.code).toBe(exp.code);
			if (exp.msg) expect(json.error.details?.message).toMatch(exp.msg);
		}
		expect(mockTree).not.toHaveBeenCalled();
		expect(mockAudit).not.toHaveBeenCalled();
	});
});

describe("admin/forumThreadType.updateConfig", () => {
	it("updates changed flags, bumps caches, and audits before/after diff", async () => {
		const { db, calls } = createMockDb();
		mockSequentialFirst(db, S.forum, [
			gateRow({ enabled: 0, required: 0, listable: 0 }),
			gateRow({ enabled: 1, required: 0, listable: 1 }),
		]);
		const res = await updateConfig(
			req("PATCH", P.cfg(), { enabled: true, listable: true }),
			envOf(db),
		);
		expect(res.status).toBe(200);
		const upd = calls.find((c) => c.sql.includes("UPDATE forums SET"));
		expect(upd?.sql).toMatch(/thread_types_enabled = \?/);
		expect(upd?.sql).toMatch(/thread_types_listable = \?/);
		expect(mockTree).toHaveBeenCalledTimes(1);
		expect(mockList).toHaveBeenCalledWith(expect.anything(), 1);
		const audited = mockAudit.mock.calls[0]?.[2];
		expect(audited).toMatchObject({
			action: "thread_type.config",
			targetType: "forum",
			targetId: 1,
			details: expect.objectContaining({
				forumId: 1,
				mutated: true,
				before: { enabled: false, required: false, listable: false, prefix: false },
				after: { enabled: true, required: false, listable: true, prefix: false },
			}),
		});
		expect(
			new Set((audited as { details: { changedFlags: string[] } }).details.changedFlags),
		).toEqual(new Set(["enabled", "listable"]));
	});

	it("no-op skips write and cache bump but still audits mutated=false", async () => {
		const { db, calls } = createMockDb({ firstResults: { [S.forum]: gateRow({ enabled: 1 }) } });
		expect((await updateConfig(req("PATCH", P.cfg(), { enabled: true }), envOf(db))).status).toBe(
			200,
		);
		expect(calls.find((c) => c.sql.includes("UPDATE forums SET"))).toBeUndefined();
		expect(mockTree).not.toHaveBeenCalled();
		expect(mockList).not.toHaveBeenCalled();
		expect(mockAudit.mock.calls[0]?.[2]?.details).toMatchObject({
			mutated: false,
			changedFlags: [],
		});
	});

	it("returns 404 when forum missing", async () => {
		const res = await updateConfig(
			req("PATCH", P.cfg(9), { enabled: true }),
			envOf(createMockDb({ firstResults: {} }).db),
		);
		expect(res.status).toBe(404);
	});

	it.each([
		["unknown fields", P.cfg(), { enabled: true, bogus: 1 }, {}],
		[
			"required=1 while enabled=0",
			P.cfg(),
			{ required: true },
			{ enabled: 0, required: 0 },
			{ code: "THREAD_TYPE_REQUIRED_NEEDS_ENABLED" },
		],
		["enabled=0 while required=1", P.cfg(), { enabled: false }, { enabled: 1, required: 1 }],
		["non-boolean flag", P.cfg(), { enabled: 1 }, {}, { msg: /enabled.*boolean/ }],
		["invalid JSON", P.cfg(), "{not-json", {}],
		["invalid forum id", P.cfg("abc"), { enabled: true }, {}],
	])("rejects %s (400) without auditing", async (_label, path, body, gate, exp) => {
		const { db } = createMockDb({ firstResults: { [S.forum]: gateRow(gate) } });
		const res = await updateConfig(req("PATCH", path, body), envOf(db));
		expect(res.status).toBe(400);
		if (exp) {
			const json = await res.json<{ error: { code: string; details?: { message?: string } } }>();
			if (exp.code) expect(json.error.code).toBe(exp.code);
			if (exp.msg) expect(json.error.details?.message).toMatch(exp.msg);
		}
		expect(mockAudit).not.toHaveBeenCalled();
	});
});
