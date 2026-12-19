import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { list as listForums } from "../../../../src/handlers/admin/forum";
import { list as listThreads } from "../../../../src/handlers/admin/thread";
import { list as listUsers } from "../../../../src/handlers/admin/user";
import { createAdminRequest } from "../../../helpers";
import { readingFixture } from "./thread-cache-fixture";

let f: ReturnType<typeof readingFixture>;
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(Date.parse("2026-09-17T12:00:00Z"));
	f = readingFixture();
	f.thread(1, { replies: 8, last_post_at: 100, last_poster: "stored" });
	f.sqlite.exec(`
		WITH RECURSIVE n(id) AS (VALUES (1) UNION ALL SELECT id + 1 FROM n WHERE id < 10000)
		INSERT INTO posts (id, thread_id, forum_id, author_id, author_name, content, position, created_at)
		SELECT id, 1, 1, 10, 'alice', 'body', id, id FROM n;
		UPDATE forums SET threads = 7, posts = 9, last_thread_id = 1, last_post_at = 100 WHERE id = 1;
		UPDATE users SET threads = 3, posts = 4, digest_posts = 2 WHERE id = 10;
	`);
});
afterEach(() => {
	f.close();
	vi.useRealTimers();
});

const LIST_HANDLERS = {
	forums: listForums,
	threads: listThreads,
	users: listUsers,
} as const;

describe("admin list statistics budgets", () => {
	it.each([
		{
			entity: "forums" as const,
			query: "",
			sqls: 1,
			id: 1,
			expected: { threads: 7, posts: 9, lastPostAt: 100 },
		},
		{
			entity: "threads" as const,
			query: "limit=20&page=1",
			sqls: 3,
			id: 1,
			expected: { replies: 8, lastPostAt: 100, lastPoster: "stored" },
		},
		{
			entity: "users" as const,
			query: "limit=20&page=1",
			sqls: 2,
			id: 10,
			expected: { threads: 3, posts: 4, digestPosts: 2 },
		},
	])(
		"$entity reads maintained metadata without scanning related tables",
		async ({ entity, query, sqls, id, expected }) => {
			const res = await LIST_HANDLERS[entity](
				createAdminRequest("GET", `/api/admin/${entity}${query ? `?${query}` : ""}`),
				f.env,
			);
			expect(res.status).toBe(200);
			const body = (await res.json()) as { data: Record<string, unknown>[] };
			const row = body.data.find((item) => item.id === id);
			expect(row).toMatchObject(expected);
			expect(row).not.toHaveProperty("messagesCount");
			expect(row).not.toHaveProperty("attachmentsCount");
			expect(f.calls).toHaveLength(sqls);
			for (const call of f.calls) {
				if (call.sql.includes("FROM users WHERE id IN")) {
					expect(call.params).toEqual([10, 20]);
					continue;
				}
				const tables = [...call.sql.matchAll(/\b(?:FROM|JOIN)\s+(\w+)/gi)].map((match) => match[1]);
				expect(new Set(tables)).toEqual(new Set([entity]));
				const plan = f.sqlite.prepare(`EXPLAIN QUERY PLAN ${call.sql}`).all(...call.params);
				expect(plan.some((step) => /CORRELATED/.test(String(step.detail)))).toBe(false);
			}
			expect(f.env.KV.get).not.toHaveBeenCalled();
			expect(f.env.KV.put).not.toHaveBeenCalled();
		},
	);
});

describe("narrow date list plans", () => {
	it.each([
		{
			entity: "users" as const,
			date: "reg_date",
			param: "regDate",
			index: "idx_users_reg_date",
		},
		{
			entity: "threads" as const,
			date: "created_at",
			param: "createdAt",
			index: "idx_threads_created",
		},
	])(
		"$entity seeks dates but preserves ID ordering and pagination",
		async ({ entity, date, param, index }) => {
			const now = Math.floor(Date.now() / 1000);
			if (entity === "users") {
				f.sqlite
					.exec(`WITH RECURSIVE n(id) AS (VALUES (100) UNION ALL SELECT id+1 FROM n WHERE id<10100)
			INSERT INTO users(id,username,reg_date) SELECT id,'history-'||id,100 FROM n`);
			} else {
				f.sqlite
					.exec(`WITH RECURSIVE n(id) AS (VALUES (100) UNION ALL SELECT id+1 FROM n WHERE id<10100)
			INSERT INTO threads(id,forum_id,author_id,subject,created_at) SELECT id,1,10,'history',100 FROM n`);
			}
			f.sqlite.exec(
				`UPDATE ${entity} SET ${date}=${now - 100} WHERE id=100; UPDATE ${entity} SET ${date}=${now - 200} WHERE id=101`,
			);
			const res = await LIST_HANDLERS[entity](
				createAdminRequest("GET", `/api/admin/${entity}?${param}Min=${now - 86400}&limit=1&page=1`),
				f.env,
			);
			expect(res.status).toBe(200);
			const body = (await res.json()) as {
				data: Record<string, unknown>[];
				meta: { total: number };
			};
			expect(body.meta.total).toBe(2);
			expect(body.data.map((row) => row.id)).toEqual([101]);
			for (const call of f.calls) {
				const plan = f.sqlite
					.prepare(`EXPLAIN QUERY PLAN ${call.sql}`)
					.all(...call.params)
					.map((row) => String(row.detail))
					.join("\n");
				if (call.sql.includes("FROM users WHERE id IN")) {
					expect(plan).toContain("SEARCH users USING INTEGER PRIMARY KEY");
					continue;
				}
				expect(plan).toContain(index);
				expect(plan).toContain(`${date}>?`);
			}
			const last =
				f.calls.find((call) => call.sql.includes("ORDER BY")) ?? expect.fail("Missing list query");
			expect(
				f.sqlite
					.prepare(last.sql.replace(` INDEXED BY ${index}`, ""))
					.all(...last.params)
					.map((row) => row.id),
			).toEqual([101]);
			expect(f.env.KV.get).not.toHaveBeenCalled();
			expect(f.env.KV.put).not.toHaveBeenCalled();
		},
	);
});
