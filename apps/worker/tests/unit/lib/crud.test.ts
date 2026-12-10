import { describe, expect, it, vi } from "vitest";
import type { EntityConfig } from "../../../src/lib/crud";
import {
	createBatchDeleteHandler,
	createCreateHandler,
	createGetByIdHandler,
	createListHandler,
	createRemoveHandler,
	createUpdateHandler,
	diffUpdateFields,
} from "../../../src/lib/crud";
import { createMockDb, makeEnv } from "../../helpers";

const testMapper = (row: Record<string, unknown>) => ({
	id: row.id,
	name: row.name,
	value: row.some_value,
});

function makeTestConfig(overrides?: Partial<EntityConfig>): EntityConfig {
	return {
		table: "test_items",
		entityName: "TEST_ITEM",
		auth: "admin",
		columns: "id, name, some_value",
		mapper: testMapper,
		notFoundCode: "TEST_ITEM_NOT_FOUND",
		filters: [
			{ param: "name", column: "name", type: "like" },
			{ param: "status", column: "status", type: "exact", parse: "int" },
			{ param: "active", column: "active", type: "exact", parse: "boolean" },
			{ param: "highlighted", column: "highlight", type: "positive" },
			{
				param: "hasFoo",
				column: "",
				type: "expr",
				trueExpr: "(foo != '' OR foo_flag = 1)",
				falseExpr: "(foo = '' AND foo_flag = 0)",
			},
		],
		createFields: [
			{
				name: "name",
				column: "name",
				required: true,
				validate: (v) => (typeof v !== "string" ? "name must be a string" : null),
			},
			{ name: "value", column: "some_value", default: 0 },
		],
		updateFields: [
			{
				name: "name",
				column: "name",
				validate: (v) => (typeof v !== "string" ? "name must be a string" : null),
			},
			{ name: "value", column: "some_value" },
		],
		canDelete: true,
		batchDelete: true,
		batchLimit: 5,
		...overrides,
	};
}

const testRow = { id: 1, name: "Item One", some_value: 42 };
const existingRow = { id: 1, name: "Old", some_value: 10 };

const makeRequest = (path: string, opts?: RequestInit): Request =>
	new Request(`https://api.example.com${path}`, opts);

const makeJsonRequest = (path: string, body: unknown, method = "POST"): Request =>
	new Request(`https://api.example.com${path}`, {
		method,
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});

const makeRawJsonRequest = (path: string, body: string, method = "POST"): Request =>
	new Request(`https://api.example.com${path}`, {
		method,
		headers: { "Content-Type": "application/json" },
		body,
	});

const listDb = (rows: Record<string, unknown>[] = [testRow], total = rows.length) =>
	createMockDb({
		firstResults: { "SELECT COUNT": { total } },
		allResults: { "SELECT id, name, some_value FROM test_items": rows },
	});

describe("createListHandler", () => {
	it("returns paginated results with defaults, empty results, and unpaginated mode", async () => {
		const { db } = listDb();
		const res = await createListHandler(makeTestConfig())(
			makeRequest("/api/admin/test-items"),
			makeEnv({ DB: db }),
		);
		const body = await res.json();
		expect(res.status).toBe(200);
		expect(body.data).toEqual([{ id: 1, name: "Item One", value: 42 }]);
		expect(body.meta).toMatchObject({ total: 1, page: 1, limit: 20 });

		const emptyRes = await createListHandler(makeTestConfig())(
			makeRequest("/api/admin/test-items"),
			makeEnv({ DB: listDb([], 0).db }),
		);
		const emptyBody = await emptyRes.json();
		expect(emptyBody.data).toEqual([]);
		expect(emptyBody.meta.total).toBe(0);

		const unpagRes = await createListHandler(makeTestConfig({ listPaginated: false }))(
			makeRequest("/api/admin/test-items"),
			makeEnv({ DB: listDb().db }),
		);
		const unpagBody = await unpagRes.json();
		expect(unpagRes.status).toBe(200);
		expect(unpagBody.data).toEqual([{ id: 1, name: "Item One", value: 42 }]);
		expect(unpagBody.meta.total).toBeUndefined();
		expect(unpagBody.meta.page).toBeUndefined();
	});

	it("respects custom page/limit offset and clamps limit to [1, 100]", async () => {
		const { db, calls } = listDb([testRow], 50);
		const res = await createListHandler(makeTestConfig())(
			makeRequest("/api/admin/test-items?page=3&limit=10"),
			makeEnv({ DB: db }),
		);
		const body = await res.json();
		expect(body.meta).toMatchObject({ page: 3, limit: 10 });
		const selectCall = calls.find((c) => c.sql.includes("LIMIT"));
		expect(selectCall?.params).toContain(10);
		expect(selectCall?.params).toContain(20);

		for (const [query, expectedLimit] of [
			["?page=1&limit=999", 100],
			["?page=1&limit=0", 1],
		] as const) {
			const r = await createListHandler(makeTestConfig())(
				makeRequest(`/api/admin/test-items${query}`),
				makeEnv({ DB: listDb([], 0).db }),
			);
			expect((await r.json()).meta.limit).toBe(expectedLimit);
		}
	});

	it.each(["?page=0", "?page=abc"])("rejects invalid page %s with 400", async (query) => {
		const res = await createListHandler(makeTestConfig())(
			makeRequest(`/api/admin/test-items${query}`),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(res.status).toBe(400);
		expect((await res.json()).error.code).toBe("INVALID_REQUEST");
	});

	it.each([
		["?name=foo", "WHERE name LIKE ?", ["%foo%"]],
		["?status=2", "WHERE status = ?", [2]],
		["?status=abc", null, []],
		["?active=true", "WHERE active = 1", []],
		["?active=1", "WHERE active = 1", []],
		["?active=false", "WHERE active = 0", []],
		["?active=0", "WHERE active = 0", []],
		["?active=maybe", null, []],
		["?highlighted=1", "WHERE highlight > 0", []],
		["?highlighted=true", "WHERE highlight > 0", []],
		["?highlighted=0", "WHERE highlight = 0", []],
		["?highlighted=maybe", null, []],
		["?hasFoo=1", "WHERE (foo != '' OR foo_flag = 1)", []],
		["?hasFoo=true", "WHERE (foo != '' OR foo_flag = 1)", []],
		["?hasFoo=0", "WHERE (foo = '' AND foo_flag = 0)", []],
		["?hasFoo=maybe", null, []],
		["?name=", null, []],
		["?name=foo&status=1", "WHERE name LIKE ? AND status = ?", ["%foo%", 1]],
	] as const)("filter %s", async (query, expectedWhere, expectedParams) => {
		const { db, calls } = listDb();
		await createListHandler(makeTestConfig())(
			makeRequest(`/api/admin/test-items${query}`),
			makeEnv({ DB: db }),
		);
		const countCall = calls.find((c) => c.sql.includes("COUNT"));
		if (expectedWhere === null) {
			expect(countCall?.sql).not.toContain("WHERE");
		} else {
			expect(countCall?.sql).toContain(expectedWhere);
			for (const p of expectedParams) expect(countCall?.params).toContain(p);
		}
	});

	const rangeConfig = () =>
		makeTestConfig({
			filters: [
				{ param: "someValue", column: "some_value", type: "range" },
				{
					param: "credits",
					column: "credits",
					type: "range",
					minParam: "creditsLow",
					maxParam: "creditsHigh",
				},
				{ param: "score", column: "score", type: "range", parse: "float" },
			],
		});

	it.each([
		["?someValueMin=10", "WHERE some_value >= ?", "<=", [10]],
		["?someValueMax=99", "WHERE some_value <= ?", ">=", [99]],
		["?someValueMin=5&someValueMax=20", "WHERE some_value >= ? AND some_value <= ?", null, [5, 20]],
		["?someValueMin=abc&someValueMax=42", "WHERE some_value <= ?", ">=", [42]],
		["?someValueMin=0&someValueMax=0", "WHERE some_value >= ? AND some_value <= ?", null, [0, 0]],
		["?someValueMin=&someValueMax=", null, null, []],
		["?creditsLow=100&creditsHigh=500", "WHERE credits >= ? AND credits <= ?", null, [100, 500]],
		["?scoreMin=1.5&scoreMax=9.75", "WHERE score >= ? AND score <= ?", null, [1.5, 9.75]],
	] as const)("range filter %s", async (query, expectedWhere, forbidden, expectedParams) => {
		const { db, calls } = listDb();
		await createListHandler(rangeConfig())(
			makeRequest(`/api/admin/test-items${query}`),
			makeEnv({ DB: db }),
		);
		const countCall = calls.find((c) => c.sql.includes("COUNT"));
		if (expectedWhere === null) {
			expect(countCall?.sql).not.toContain("WHERE");
		} else {
			expect(countCall?.sql).toContain(expectedWhere);
			if (forbidden) expect(countCall?.sql).not.toContain(forbidden);
			expect(countCall?.params).toEqual([...expectedParams]);
		}
	});

	it("handles sort order, string exact filter, no filters, CORS origin, and missing count error", async () => {
		const { db: db1, calls: c1 } = listDb([], 0);
		await createListHandler(makeTestConfig({ listSort: "name ASC" }))(
			makeRequest("/api/admin/test-items"),
			makeEnv({ DB: db1 }),
		);
		expect(c1.find((c) => c.sql.includes("ORDER BY"))?.sql).toContain("ORDER BY name ASC");

		const { db: db2, calls: c2 } = listDb([], 0);
		await createListHandler(makeTestConfig())(
			makeRequest("/api/admin/test-items"),
			makeEnv({ DB: db2 }),
		);
		expect(c2.find((c) => c.sql.includes("ORDER BY"))?.sql).toContain("ORDER BY id DESC");

		const { db: db3, calls: c3 } = listDb();
		await createListHandler(
			makeTestConfig({ filters: [{ param: "code", column: "code", type: "exact" }] }),
		)(makeRequest("/api/admin/test-items?code=ABC"), makeEnv({ DB: db3 }));
		const countCall = c3.find((c) => c.sql.includes("COUNT"));
		expect(countCall?.sql).toContain("WHERE code = ?");
		expect(countCall?.params).toContain("ABC");

		const noFilterRes = await createListHandler(makeTestConfig({ filters: undefined }))(
			makeRequest("/api/admin/test-items"),
			makeEnv({ DB: listDb([], 0).db }),
		);
		expect(noFilterRes.status).toBe(200);

		const corsRes = await createListHandler(makeTestConfig())(
			makeRequest("/api/admin/test-items", { headers: { Origin: "http://localhost:3000" } }),
			makeEnv({ DB: listDb([], 0).db }),
		);
		expect(corsRes.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:3000");

		await expect(
			createListHandler(makeTestConfig())(
				makeRequest("/api/admin/test-items"),
				makeEnv({ DB: createMockDb({ allResults: {} }).db }),
			),
		).rejects.toThrow("Admin entity count could not be loaded");
	});

	it("runs enrichListRows in paginated & unpaginated modes and skips when empty", async () => {
		const { db } = listDb([
			{ id: 1, name: "a", some_value: 10 },
			{ id: 2, name: "b", some_value: 20 },
		]);
		const res = await createListHandler(
			makeTestConfig({
				mapper: (row) => ({ id: row.id, name: row.name, value: row.some_value, extra: row.extra }),
				enrichListRows: async (rows) => rows.map((r) => ({ ...r, extra: `enriched-${r.id}` })),
			}),
		)(makeRequest("/api/admin/test-items"), makeEnv({ DB: db }));
		expect((await res.json()).data).toEqual([
			{ id: 1, name: "a", value: 10, extra: "enriched-1" },
			{ id: 2, name: "b", value: 20, extra: "enriched-2" },
		]);

		let called = false;
		await createListHandler(
			makeTestConfig({
				enrichListRows: async (rows) => {
					called = rows.length > 0;
					return rows;
				},
			}),
		)(makeRequest("/api/admin/test-items"), makeEnv({ DB: listDb([], 0).db }));
		expect(called).toBe(false);

		const unpagRes = await createListHandler(
			makeTestConfig({
				listPaginated: false,
				mapper: (row) => ({ id: row.id, mark: row.mark }),
				enrichListRows: async (rows) => rows.map((r) => ({ ...r, mark: "ok" })),
			}),
		)(
			makeRequest("/api/admin/test-items"),
			makeEnv({ DB: listDb([{ id: 1, name: "a", some_value: 10 }]).db }),
		);
		expect((await unpagRes.json()).data).toEqual([{ id: 1, mark: "ok" }]);
	});
});

describe("createGetByIdHandler", () => {
	it("returns mapped entity, 404 (custom & default code), and 400 on invalid ID", async () => {
		const { db } = createMockDb({
			firstResults: { "SELECT id, name, some_value FROM test_items WHERE id": testRow },
		});
		const ok = await createGetByIdHandler(makeTestConfig())(
			makeRequest("/api/admin/test-items/1"),
			makeEnv({ DB: db }),
		);
		expect(ok.status).toBe(200);
		expect((await ok.json()).data).toEqual({ id: 1, name: "Item One", value: 42 });

		const notFound = await createGetByIdHandler(makeTestConfig())(
			makeRequest("/api/admin/test-items/999"),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(notFound.status).toBe(404);
		expect((await notFound.json()).error.code).toBe("TEST_ITEM_NOT_FOUND");

		const defaultNotFound = await createGetByIdHandler(makeTestConfig({ notFoundCode: undefined }))(
			makeRequest("/api/admin/test-items/999"),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(defaultNotFound.status).toBe(404);
		expect((await defaultNotFound.json()).error.code).toBe("NOT_FOUND");

		const badId = await createGetByIdHandler(makeTestConfig())(
			makeRequest("/api/admin/test-items/abc"),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(badId.status).toBe(400);
		const badBody = await badId.json();
		expect(badBody.error.code).toBe("INVALID_REQUEST");
		expect(badBody.error.details.message).toContain("test_item");
	});
});

describe("createCreateHandler", () => {
	const insertDb = (id: number, name: string, someValue: number) =>
		createMockDb({
			runResults: {
				"INSERT INTO test_items": { success: true, meta: { last_row_id: id, changes: 1 } },
			},
			firstResults: {
				"SELECT id, name, some_value FROM test_items WHERE id": { id, name, some_value: someValue },
			},
		});

	it("creates entity (201) and applies defaults when optional fields omitted", async () => {
		const res = await createCreateHandler(makeTestConfig())(
			makeJsonRequest("/api/admin/test-items", { name: "New Item", value: 5 }),
			makeEnv({ DB: insertDb(10, "New Item", 5).db }),
		);
		expect(res.status).toBe(201);
		expect((await res.json()).data).toEqual({ id: 10, name: "New Item", value: 5 });

		const { db, calls } = insertDb(11, "Defaults", 0);
		await createCreateHandler(makeTestConfig())(
			makeJsonRequest("/api/admin/test-items", { name: "Defaults" }),
			makeEnv({ DB: db }),
		);
		expect(calls.find((c) => c.sql.includes("INSERT"))?.params).toContain(0);
	});

	it.each([
		[{ value: 5 }, "name is required"],
		[{ name: "", value: 5 }, "name is required"],
		[{ name: null, value: 5 }, "name is required"],
		[{ name: 12345 }, "name must be a string"],
	])("returns 400 for invalid payload %j", async (payload, expectedMsg) => {
		const res = await createCreateHandler(makeTestConfig())(
			makeJsonRequest("/api/admin/test-items", payload),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(res.status).toBe(400);
		const body = await res.json();
		expect(body.error.code).toBe("INVALID_BODY");
		expect(body.error.details.message).toContain(expectedMsg);
	});

	it("returns 400 for invalid JSON and 500 when createFields unconfigured", async () => {
		const badJson = await createCreateHandler(makeTestConfig())(
			makeRawJsonRequest("/api/admin/test-items", "not-json{{{"),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(badJson.status).toBe(400);
		expect((await badJson.json()).error).toMatchObject({
			code: "INVALID_BODY",
			details: { message: "Invalid JSON body" },
		});

		const noFields = await createCreateHandler(makeTestConfig({ createFields: undefined }))(
			makeJsonRequest("/api/admin/test-items", { name: "Test" }),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(noFields.status).toBe(500);
		expect((await noFields.json()).error.code).toBe("INTERNAL_ERROR");
	});

	it("runs beforeCreate (abort/pass) and afterCreate (skip when last_row_id=0)", async () => {
		const abortHook = vi.fn(
			async () => new Response(JSON.stringify({ error: { code: "HOOK_ERROR" } }), { status: 403 }),
		);
		const aborted = await createCreateHandler(makeTestConfig({ beforeCreate: abortHook }))(
			makeJsonRequest("/api/admin/test-items", { name: "Test" }),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(aborted.status).toBe(403);
		expect(abortHook).toHaveBeenCalledTimes(1);

		const passHook = vi.fn(async () => undefined);
		const afterCreate = vi.fn(async () => {});
		const env = makeEnv({ DB: insertDb(30, "After", 7).db });
		const ok = await createCreateHandler(makeTestConfig({ beforeCreate: passHook, afterCreate }))(
			makeJsonRequest("/api/admin/test-items", { name: "After", value: 7 }),
			env,
		);
		expect(ok.status).toBe(201);
		expect(passHook).toHaveBeenCalledTimes(1);
		expect(afterCreate).toHaveBeenCalledWith(
			30,
			{ name: "After", some_value: 7 },
			env,
			undefined,
			expect.any(Request),
		);

		const afterZero = vi.fn(async () => {});
		await createCreateHandler(makeTestConfig({ afterCreate: afterZero }))(
			makeJsonRequest("/api/admin/test-items", { name: "Zero" }),
			makeEnv({ DB: insertDb(0, "Zero", 0).db }),
		);
		expect(afterZero).not.toHaveBeenCalled();
	});
});

describe("createUpdateHandler", () => {
	const updateDb = (updatedName = "Updated") =>
		createMockDb({
			firstResults: {
				"SELECT * FROM test_items WHERE id": existingRow,
				"SELECT id, name, some_value FROM test_items WHERE id": {
					id: 1,
					name: updatedName,
					some_value: 10,
				},
			},
		});

	it("updates entity and runs beforeUpdate/afterUpdate hooks", async () => {
		const beforeUpdate = vi.fn(async () => undefined);
		const afterUpdate = vi.fn(async () => {});
		const env = makeEnv({ DB: updateDb("Updated").db });
		const res = await createUpdateHandler(makeTestConfig({ beforeUpdate, afterUpdate }))(
			makeJsonRequest("/api/admin/test-items/1", { name: "Updated" }, "PATCH"),
			env,
		);
		expect(res.status).toBe(200);
		expect((await res.json()).data).toEqual({ id: 1, name: "Updated", value: 10 });
		expect(afterUpdate).toHaveBeenCalledWith(
			1,
			{ name: "Updated" },
			existingRow,
			env,
			undefined,
			expect.any(Request),
			{ name: "Updated" },
		);

		const blockHook = vi.fn(
			async () => new Response(JSON.stringify({ error: { code: "HOOK_BLOCK" } }), { status: 409 }),
		);
		const env2 = makeEnv({ DB: updateDb().db });
		const blocked = await createUpdateHandler(makeTestConfig({ beforeUpdate: blockHook }))(
			makeJsonRequest("/api/admin/test-items/1", { name: "New" }, "PATCH"),
			env2,
		);
		expect(blocked.status).toBe(409);
		expect(blockHook).toHaveBeenCalledWith(
			1,
			{ name: "New" },
			existingRow,
			env2,
			undefined,
			expect.any(Request),
		);
	});

	it("handles 404, empty body, validation failure, invalid ID/JSON, and missing updateFields", async () => {
		const notFound = await createUpdateHandler(makeTestConfig())(
			makeJsonRequest("/api/admin/test-items/999", { name: "Nope" }, "PATCH"),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(notFound.status).toBe(404);
		expect((await notFound.json()).error.code).toBe("TEST_ITEM_NOT_FOUND");

		const empty = await createUpdateHandler(makeTestConfig())(
			makeJsonRequest("/api/admin/test-items/1", {}, "PATCH"),
			makeEnv({ DB: updateDb().db }),
		);
		expect(empty.status).toBe(400);
		expect((await empty.json()).error.details.message).toContain("At least one field");

		const invalid = await createUpdateHandler(makeTestConfig())(
			makeJsonRequest("/api/admin/test-items/1", { name: 999 }, "PATCH"),
			makeEnv({ DB: updateDb().db }),
		);
		expect(invalid.status).toBe(400);
		expect((await invalid.json()).error.details.message).toBe("name must be a string");

		const badId = await createUpdateHandler(makeTestConfig())(
			makeJsonRequest("/api/admin/test-items/abc", { name: "X" }, "PATCH"),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(badId.status).toBe(400);
		expect((await badId.json()).error.code).toBe("INVALID_REQUEST");

		const badJson = await createUpdateHandler(makeTestConfig())(
			makeRawJsonRequest("/api/admin/test-items/1", "bad{json", "PATCH"),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(badJson.status).toBe(400);
		expect((await badJson.json()).error.code).toBe("INVALID_BODY");

		const noFields = await createUpdateHandler(makeTestConfig({ updateFields: undefined }))(
			makeJsonRequest("/api/admin/test-items/1", { name: "X" }, "PATCH"),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(noFields.status).toBe(500);
		expect((await noFields.json()).error.code).toBe("INTERNAL_ERROR");
	});
});

describe("createRemoveHandler", () => {
	const existing = { id: 1, name: "Gone", some_value: 99 };

	it("deletes entity and runs beforeDelete/afterDelete hooks", async () => {
		const beforeDelete = vi.fn(async () => undefined);
		const afterDelete = vi.fn(async () => {});
		const env = makeEnv({
			DB: createMockDb({ firstResults: { "SELECT * FROM test_items WHERE id": existing } }).db,
		});
		const res = await createRemoveHandler(makeTestConfig({ beforeDelete, afterDelete }))(
			makeRequest("/api/admin/test-items/1", { method: "DELETE" }),
			env,
		);
		expect(res.status).toBe(200);
		expect((await res.json()).data).toEqual({ deleted: true, id: 1 });
		expect(beforeDelete).toHaveBeenCalledTimes(1);
		expect(afterDelete).toHaveBeenCalledWith(1, existing, env, undefined, expect.any(Request));

		const abortHook = vi.fn(
			async () =>
				new Response(JSON.stringify({ error: { code: "HAS_CHILDREN" } }), { status: 409 }),
		);
		const blocked = await createRemoveHandler(makeTestConfig({ beforeDelete: abortHook }))(
			makeRequest("/api/admin/test-items/1", { method: "DELETE" }),
			makeEnv({
				DB: createMockDb({ firstResults: { "SELECT * FROM test_items WHERE id": existing } }).db,
			}),
		);
		expect(blocked.status).toBe(409);
	});

	it("handles 404 (custom/default), 400 invalid ID, and 403 when canDelete=false", async () => {
		const notFound = await createRemoveHandler(makeTestConfig())(
			makeRequest("/api/admin/test-items/999", { method: "DELETE" }),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(notFound.status).toBe(404);
		expect((await notFound.json()).error.code).toBe("TEST_ITEM_NOT_FOUND");

		const defNotFound = await createRemoveHandler(makeTestConfig({ notFoundCode: undefined }))(
			makeRequest("/api/admin/test-items/999", { method: "DELETE" }),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(defNotFound.status).toBe(404);
		expect((await defNotFound.json()).error.code).toBe("NOT_FOUND");

		const badId = await createRemoveHandler(makeTestConfig())(
			makeRequest("/api/admin/test-items/abc", { method: "DELETE" }),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(badId.status).toBe(400);
		expect((await badId.json()).error.code).toBe("INVALID_REQUEST");

		const forbidden = await createRemoveHandler(makeTestConfig({ canDelete: false }))(
			makeRequest("/api/admin/test-items/1", { method: "DELETE" }),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(forbidden.status).toBe(403);
		expect((await forbidden.json()).error.code).toBe("FORBIDDEN");
	});
});

describe("createBatchDeleteHandler", () => {
	const foundDb = () =>
		createMockDb({
			firstResults: {
				"SELECT * FROM test_items WHERE id": { id: 1, name: "A", some_value: 0 },
			},
		});

	it("deletes numeric/string ids, converts string ids to numbers, filters bad ids, and respects default batchLimit", async () => {
		const res = await createBatchDeleteHandler(makeTestConfig())(
			makeJsonRequest("/api/admin/test-items/batch-delete", { ids: [1, 2, 3] }),
			makeEnv({ DB: foundDb().db }),
		);
		expect(res.status).toBe(200);
		expect((await res.json()).data).toEqual({ deleted: true, count: 3 });

		const filtered = await createBatchDeleteHandler(makeTestConfig())(
			makeJsonRequest("/api/admin/test-items/batch-delete", { ids: [1, "abc", 3] }),
			makeEnv({ DB: foundDb().db }),
		);
		expect((await filtered.json()).data).toEqual({ deleted: true, count: 2 });

		const { db, calls } = foundDb();
		const strIds = await createBatchDeleteHandler(makeTestConfig())(
			makeJsonRequest("/api/admin/test-items/batch-delete", { ids: ["1", "2"] }),
			makeEnv({ DB: db }),
		);
		expect(strIds.status).toBe(200);
		for (const call of calls.filter((c) => c.sql.includes("DELETE"))) {
			expect(typeof call.params[0]).toBe("number");
		}

		const defLimit = await createBatchDeleteHandler(makeTestConfig({ batchLimit: undefined }))(
			makeJsonRequest("/api/admin/test-items/batch-delete", { ids: [1, 2, 3, 4, 5, 6] }),
			makeEnv({ DB: foundDb().db }),
		);
		expect(defLimit.status).toBe(200);
	});

	it.each([
		[{ ids: [] }, "INVALID_BODY", "non-empty array"],
		[{ ids: "not-array" }, "INVALID_BODY", ""],
		[{}, "INVALID_BODY", ""],
		[{ ids: [1, 2, 3, 4, 5, 6] }, "BATCH_LIMIT_EXCEEDED", "5"],
		[{ ids: ["abc", "def", "xyz"] }, "INVALID_BODY", "valid numbers"],
	])("rejects invalid batch payload %j", async (payload, code, msgPart) => {
		const res = await createBatchDeleteHandler(makeTestConfig({ batchLimit: 5 }))(
			makeJsonRequest("/api/admin/test-items/batch-delete", payload),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(res.status).toBe(400);
		const body = await res.json();
		expect(body.error.code).toBe(code);
		if (msgPart) expect(body.error.details.message).toContain(msgPart);
	});

	it("returns 400 on invalid JSON body", async () => {
		const res = await createBatchDeleteHandler(makeTestConfig())(
			makeRawJsonRequest("/api/admin/test-items/batch-delete", "not-json"),
			makeEnv({ DB: createMockDb().db }),
		);
		expect(res.status).toBe(400);
		expect((await res.json()).error.code).toBe("INVALID_BODY");
	});

	it("skips missing rows and beforeDelete-blocked ids and passes deleted rows to afterBatchDelete", async () => {
		const rowsById = new Map([
			[1, { id: 1, name: "A", some_value: 10 }],
			[2, { id: 2, name: "B", some_value: 20 }],
			[3, { id: 3, name: "C", some_value: 30 }],
		]);
		const beforeDelete = vi.fn(async (id: number) =>
			id === 2
				? new Response(JSON.stringify({ error: { code: "BLOCKED" } }), { status: 409 })
				: undefined,
		);
		const afterDelete = vi.fn(async () => {});
		const afterBatchDelete = vi.fn(async () => {});
		const { db } = createMockDb({
			firstResults: {
				"SELECT * FROM test_items WHERE id": ([id]: unknown[]) => rowsById.get(Number(id)) ?? null,
			},
		});
		const req = makeJsonRequest("/api/admin/test-items/batch-delete", { ids: [1, 2, 3, 4] });
		const res = await createBatchDeleteHandler(
			makeTestConfig({ batchLimit: 10, beforeDelete, afterDelete, afterBatchDelete }),
		)(req, makeEnv({ DB: db }));

		expect(res.status).toBe(200);
		expect((await res.json()).data).toEqual({ deleted: true, count: 2 });
		expect(beforeDelete).toHaveBeenCalledTimes(3);
		expect(afterDelete).toHaveBeenCalledTimes(2);
		for (const call of afterDelete.mock.calls) expect(call[4]).toBeUndefined();
		expect(afterBatchDelete).toHaveBeenCalledTimes(1);
		expect(afterBatchDelete.mock.calls[0]?.[0]).toEqual([
			{ id: 1, name: "A", some_value: 10 },
			{ id: 3, name: "C", some_value: 30 },
		]);
		expect(afterBatchDelete.mock.calls[0]?.[3]).toBe(req);
	});

	it("regression: dedupes duplicate ids before parallel fan-out so afterDelete never double-decrements", async () => {
		const beforeDelete = vi.fn(async () => undefined);
		const afterDelete = vi.fn(async () => {});
		const { db } = createMockDb({
			firstResults: {
				"SELECT * FROM test_items WHERE id": { id: 42, name: "X", some_value: 0 },
			},
		});
		const res = await createBatchDeleteHandler(makeTestConfig({ beforeDelete, afterDelete }))(
			makeJsonRequest("/api/admin/test-items/batch-delete", { ids: [42, 42, "42", 42] }),
			makeEnv({ DB: db }),
		);
		expect(res.status).toBe(200);
		expect((await res.json()).data).toEqual({ deleted: true, count: 1 });
		expect(beforeDelete).toHaveBeenCalledTimes(1);
		expect(afterDelete).toHaveBeenCalledTimes(1);
	});
});

describe("diffUpdateFields", () => {
	const fields = [
		{ name: "title", column: "title" },
		{ name: "content", column: "content" },
		{ name: "status", column: "status" },
		{ name: "forumId", column: "forum_id" },
	];

	it("returns null when unchanged, redacts PII lengths, and records non-length diffs", () => {
		const existing = { title: "Same", content: "Body", status: 1, forum_id: 5 };
		expect(
			diffUpdateFields(fields, { title: "Same", status: 1, unknownField: 99 }, existing, {
				title: "title",
			}),
		).toBeNull();

		const pii = diffUpdateFields(
			fields,
			{ title: "Secret New Title", content: "Secret New Body" },
			{ title: "Old", content: "Old body", status: 1, forum_id: 5 },
			{ title: "title", content: "body" },
		);
		expect(pii).toEqual({
			changedFields: ["title", "content"],
			titleLengthBefore: 3,
			titleLengthAfter: "Secret New Title".length,
			bodyLengthBefore: 8,
			bodyLengthAfter: "Secret New Body".length,
		});
		expect(JSON.stringify(pii)).not.toContain("Secret");

		expect(
			diffUpdateFields(
				fields,
				{ title: "New", status: 1, forumId: 9 },
				{ title: "Old", content: "Body", status: 0, forum_id: 5 },
				{ title: "title" },
			),
		).toEqual({
			changedFields: ["title", "status", "forumId"],
			titleLengthBefore: 3,
			titleLengthAfter: 3,
			before: { status: 0, forumId: 5 },
			after: { status: 1, forumId: 9 },
		});
	});
});
