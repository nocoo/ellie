import { beforeEach, describe, expect, it, vi } from "vitest";

import { create } from "../../../src/handlers/thread";
import type { Env } from "../../../src/lib/env";
import {
	createJwtForRole,
	createMockKV,
	makeD1ForumRow,
	makeD1ThreadRow,
	TEST_JWT_SECRET,
} from "../../helpers";

const mockEnv: Env = {
	API_KEY: "k",
	DB: {} as D1Database,
	ENVIRONMENT: "test",
	JWT_SECRET: TEST_JWT_SECRET,
	KV: createMockKV(),
	USE_KV_USER_CACHE: "false",
};

interface PrepareCall {
	sql: string;
	binds: unknown[];
}

function dispatchFirst(
	sql: string,
	forum: ReturnType<typeof makeD1ForumRow>,
	typeRow: { id: number; forum_id: number; name: string } | null,
	createdThread: Record<string, unknown>,
): unknown {
	if (sql.includes("SELECT role, status, email_verified_at FROM users")) {
		return { role: 0, status: 0, email_verified_at: 1700000000 };
	}
	if (sql.includes("SELECT key, value FROM settings")) return null;
	if (sql.includes("SELECT status, avatar_path, reg_date, role FROM users")) {
		return {
			status: 0,
			avatar_path: "avatars/x.jpg",
			reg_date: 0,
			role: 0,
		};
	}
	if (sql.includes("FROM forums WHERE id")) return forum;
	if (sql.includes("forum_thread_types")) return typeRow;
	if (sql.includes("SELECT username FROM users")) return { username: "alice" };
	if (sql.includes("SELECT * FROM threads WHERE id")) return createdThread;
	return null;
}

function makeDb({
	forum,
	typeRow,
	createdThread = makeD1ThreadRow({ id: 100 }),
}: {
	forum: ReturnType<typeof makeD1ForumRow>;
	typeRow: { id: number; forum_id: number; name: string } | null;
	createdThread?: Record<string, unknown>;
}): { db: D1Database; calls: PrepareCall[]; batchCalls: unknown[][] } {
	const calls: PrepareCall[] = [];
	const batchCalls: unknown[][] = [];
	const prepare = vi.fn((sql: string) => {
		const stmt = {
			bind: vi.fn((...binds: unknown[]) => {
				calls.push({ sql, binds });
				return {
					first: vi.fn(async () => dispatchFirst(sql, forum, typeRow, createdThread)),
					all: vi.fn(async () => ({ results: [] })),
					run: vi.fn(async () => ({ success: true, meta: { last_row_id: 100 } })),
				};
			}),
			first: vi.fn(async () => null),
			run: vi.fn(async () => ({ success: true, meta: { last_row_id: 100 } })),
			all: vi.fn(async () => ({ results: [] })),
		};
		return stmt;
	});
	const db = {
		prepare,
		batch: vi.fn(async (stmts: unknown[]) => {
			batchCalls.push(stmts);
			return [{ success: true }, { success: true }, { success: true }];
		}),
	} as unknown as D1Database;
	return { db, calls, batchCalls };
}

async function postCreate(env: Env, body: unknown): Promise<Response> {
	const token = await createJwtForRole(0, 42);
	return create(
		new Request("https://example.com/api/v1/threads", {
			method: "POST",
			headers: { Authorization: `Bearer ${token}` },
			body: JSON.stringify(body),
		}),
		env,
	);
}

describe("POST /api/v1/threads — typeId validation + denorm write", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("typeId=1abc → 400 INVALID_BODY (strict parse, no DB hit)", async () => {
		const { db, calls } = makeDb({ forum: makeD1ForumRow({ id: 1 }), typeRow: null });
		const env = { ...mockEnv, DB: db };
		const res = await postCreate(env, {
			forumId: 1,
			subject: "x",
			content: "y",
			typeId: "1abc",
		});
		expect(res.status).toBe(400);
		expect(calls.find((c) => c.sql.includes("forum_thread_types"))).toBeUndefined();
		expect(calls.find((c) => c.sql.includes("INSERT INTO threads"))).toBeUndefined();
	});

	it("forum.thread_types_required=1 + no typeId → 400", async () => {
		const { db, calls } = makeDb({
			forum: makeD1ForumRow({ id: 1, thread_types_enabled: 1, thread_types_required: 1 }),
			typeRow: null,
		});
		const env = { ...mockEnv, DB: db };
		const res = await postCreate(env, { forumId: 1, subject: "x", content: "y" });
		expect(res.status).toBe(400);
		const body = await res.json<{ error: { details?: { message?: string } } }>();
		expect(body.error.details?.message).toBe("Forum requires a thread type");
		expect(calls.find((c) => c.sql.includes("INSERT INTO threads"))).toBeUndefined();
	});

	it("forum.thread_types_enabled=0 + non-zero typeId → 400 (forumDisabled)", async () => {
		const { db, calls } = makeDb({
			forum: makeD1ForumRow({ id: 1, thread_types_enabled: 0 }),
			typeRow: null,
		});
		const env = { ...mockEnv, DB: db };
		const res = await postCreate(env, {
			forumId: 1,
			subject: "x",
			content: "y",
			typeId: 11,
		});
		expect(res.status).toBe(400);
		expect(calls.find((c) => c.sql.includes("forum_thread_types"))).toBeUndefined();
		expect(calls.find((c) => c.sql.includes("INSERT INTO threads"))).toBeUndefined();
	});

	it("typeId resolves to an enabled row → INSERT writes synthetic id + denorm name", async () => {
		const { db, calls } = makeDb({
			forum: makeD1ForumRow({ id: 1, thread_types_enabled: 1, thread_types_required: 0 }),
			typeRow: { id: 11, forum_id: 1, name: "Question" },
		});
		const env = { ...mockEnv, DB: db };
		const res = await postCreate(env, {
			forumId: 1,
			subject: "x",
			content: "y",
			typeId: 11,
		});
		expect(res.status).toBe(201);

		const lookup = calls.find((c) => c.sql.includes("forum_thread_types"));
		expect(lookup).toBeDefined();
		expect(lookup?.binds).toEqual([11, 1]);

		const insertCall = calls.find((c) => c.sql.includes("INSERT INTO threads"));
		expect(insertCall).toBeDefined();
		expect(insertCall?.sql).toMatch(/type_id\s*,\s*type_name/);
		const binds = insertCall?.binds ?? [];
		expect(binds[binds.length - 2]).toBe(11);
		expect(binds[binds.length - 1]).toBe("Question");
	});

	it("typeId absent on non-required forum → INSERT writes type_id=0, type_name='' (no NULLs)", async () => {
		const { db, calls } = makeDb({
			forum: makeD1ForumRow({ id: 1, thread_types_enabled: 1, thread_types_required: 0 }),
			typeRow: null,
		});
		const env = { ...mockEnv, DB: db };
		const res = await postCreate(env, { forumId: 1, subject: "x", content: "y" });
		expect(res.status).toBe(201);

		expect(calls.find((c) => c.sql.includes("forum_thread_types"))).toBeUndefined();

		const insertCall = calls.find((c) => c.sql.includes("INSERT INTO threads"));
		expect(insertCall).toBeDefined();
		const binds = insertCall?.binds ?? [];
		expect(binds[binds.length - 2]).toBe(0);
		expect(binds[binds.length - 1]).toBe("");
	});

	it("typeId=0 explicit → treated as absent; non-required forum still creates with 0/''", async () => {
		const { db, calls } = makeDb({
			forum: makeD1ForumRow({ id: 1, thread_types_enabled: 1, thread_types_required: 0 }),
			typeRow: null,
		});
		const env = { ...mockEnv, DB: db };
		const res = await postCreate(env, {
			forumId: 1,
			subject: "x",
			content: "y",
			typeId: 0,
		});
		expect(res.status).toBe(201);
		expect(calls.find((c) => c.sql.includes("forum_thread_types"))).toBeUndefined();
		const insertCall = calls.find((c) => c.sql.includes("INSERT INTO threads"));
		const binds = insertCall?.binds ?? [];
		expect(binds[binds.length - 2]).toBe(0);
		expect(binds[binds.length - 1]).toBe("");
	});

	it("cross-forum synthetic typeId → 400 notFound (lookup binds forum_id so D1 returns null)", async () => {
		const { db, calls } = makeDb({
			forum: makeD1ForumRow({ id: 1, thread_types_enabled: 1, thread_types_required: 0 }),
			typeRow: null,
		});
		const env = { ...mockEnv, DB: db };
		const res = await postCreate(env, {
			forumId: 1,
			subject: "x",
			content: "y",
			typeId: 11,
		});
		expect(res.status).toBe(400);
		const lookup = calls.find((c) => c.sql.includes("forum_thread_types"));
		expect(lookup?.binds).toEqual([11, 1]);
		expect(calls.find((c) => c.sql.includes("INSERT INTO threads"))).toBeUndefined();
	});

	it("forum SELECT widened to include thread_types_enabled / thread_types_required", async () => {
		const { db, calls } = makeDb({
			forum: makeD1ForumRow({ id: 1, thread_types_enabled: 1, thread_types_required: 0 }),
			typeRow: { id: 11, forum_id: 1, name: "Q" },
		});
		const env = { ...mockEnv, DB: db };
		await postCreate(env, { forumId: 1, subject: "x", content: "y", typeId: 11 });
		const forumCall = calls.find((c) => c.sql.includes("FROM forums WHERE id"));
		expect(forumCall?.sql).toMatch(/thread_types_enabled/);
		expect(forumCall?.sql).toMatch(/thread_types_required/);
	});
});
