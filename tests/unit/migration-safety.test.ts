import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS_DIR = join(import.meta.dir, "..", "..", "apps", "worker", "migrations");

function listMigrations(): string[] {
	return readdirSync(MIGRATIONS_DIR)
		.filter((name) => name.endsWith(".sql"))
		.sort((a, b) => a.localeCompare(b));
}

function migrationNumber(filename: string): number {
	const match = /^(\d+)_/.exec(filename);
	return match ? Number(match[1]) : 0;
}

describe("migration safety guardrails", () => {
	test("migrations >= 0060 contain at most one ALTER TABLE ... DROP COLUMN", () => {
		for (const file of listMigrations()) {
			if (migrationNumber(file) < 60) continue;
			const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
			const stripped = sql.replace(/--[^\n]*/g, "");
			const dropColumnMatches = stripped.match(/ALTER\s+TABLE\s+[\w"`]+\s+DROP\s+COLUMN\b/gi) ?? [];
			expect(
				dropColumnMatches.length,
				`${file} has ${dropColumnMatches.length} DROP COLUMN statements; limit to 1 per migration for D1 safety`,
			).toBeLessThanOrEqual(1);
		}
	});

	test("all migrations replay cleanly in order and uphold retired-table / index invariants", () => {
		const files = listMigrations();
		expect(files.length).toBeGreaterThan(0);

		const db = new Database(":memory:");
		try {
			for (const file of files) {
				const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
				expect(() => db.exec(sql), `Migration replay failed on ${file}`).not.toThrow();
			}

			const retiredTables = db
				.prepare(
					"SELECT name FROM sqlite_master WHERE type='table' AND name IN ('kv_cache_metrics_minute', 'analytics_daily_targets', 'kv_cache_metrics_hour')",
				)
				.all() as { name: string }[];
			expect(retiredTables).toEqual([]);

			const expectedIndexes = db
				.prepare(
					"SELECT name, sql FROM sqlite_master WHERE type='index' AND name IN ('users_email_normalized_uniq', 'idx_threads_forum_latest', 'idx_threads_sticky', 'idx_threads_forum_type', 'idx_threads_created', 'idx_users_reg_date', 'idx_posts_created')",
				)
				.all() as { name: string; sql: string }[];
			const byName = new Map(expectedIndexes.map((row) => [row.name, row.sql]));
			expect([...byName.keys()].sort()).toEqual([
				"idx_posts_created",
				"idx_threads_created",
				"idx_threads_forum_latest",
				"idx_threads_forum_type",
				"idx_threads_sticky",
				"idx_users_reg_date",
				"users_email_normalized_uniq",
			]);
			expect(byName.get("idx_threads_sticky")).toContain("WHERE sticky > 0");
			expect(byName.get("idx_threads_forum_type")).toContain("WHERE sticky >= 0 AND type_id > 0");
			expect(byName.get("idx_threads_created")).toContain("WHERE created_at >= 1704067200");
			expect(byName.get("idx_users_reg_date")).toContain("WHERE reg_date >= 1704067200");
			expect(byName.get("idx_posts_created")).toContain("WHERE created_at >= 1704067200");
			expect(byName.get("users_email_normalized_uniq")).toMatch(
				/WHERE\s+email_normalized\s*!=\s*''/i,
			);

			const checkinCols = db.prepare("PRAGMA table_info(checkin_history)").all() as {
				name: string;
				type: string;
				notnull: number;
				pk: number;
			}[];
			expect(
				checkinCols
					.filter((c) => c.pk > 0)
					.sort((a, b) => a.pk - b.pk)
					.map((c) => c.name),
			).toEqual(["user_id", "date_local"]);
			expect(checkinCols.find((c) => c.name === "date_local")).toMatchObject({
				type: "TEXT",
				notnull: 1,
			});

			const threadTypeCols = db.prepare("PRAGMA table_info(forum_thread_types)").all() as {
				name: string;
				type: string;
				notnull: number;
				dflt_value: unknown;
			}[];
			expect(threadTypeCols.find((c) => c.name === "source_typeid")).toMatchObject({
				type: "INTEGER",
				notnull: 1,
				dflt_value: "0",
			});
			const sourceIdx = db.prepare("PRAGMA index_info(idx_forum_thread_types_source)").all() as {
				name: string;
			}[];
			expect(sourceIdx.map((c) => c.name)).toEqual(["forum_id", "source_typeid"]);
			const threadFks = db.prepare("PRAGMA foreign_key_list(threads)").all() as {
				from: string;
			}[];
			expect(threadFks.some((fk) => fk.from === "type_id")).toBe(false);

			const loginCols = db.prepare("PRAGMA table_info(login_history)").all() as {
				name: string;
				notnull: number;
			}[];
			expect(loginCols.find((c) => c.name === "user_id")?.notnull).toBe(0);
			const loginErrIdx = db
				.prepare(
					"SELECT sql FROM sqlite_master WHERE type='index' AND name = 'idx_login_history_error_created'",
				)
				.get() as { sql: string } | null;
			expect(loginErrIdx?.sql).toMatch(/WHERE\s+error_code\s*!=\s*''/i);

			const recCols = db.prepare("PRAGMA table_info(forum_recommended_threads)").all() as {
				name: string;
				notnull: number;
				pk: number;
			}[];
			expect(
				recCols
					.filter((c) => c.pk > 0)
					.sort((a, b) => a.pk - b.pk)
					.map((c) => c.name),
			).toEqual(["forum_id", "thread_id"]);
			expect(recCols.every((c) => c.notnull === 1)).toBe(true);
			const extraIndexes = db
				.prepare(
					"SELECT name FROM sqlite_master WHERE type='index' AND name IN ('idx_checkin_history_date', 'idx_forum_thread_types_forum', 'idx_forum_recommended_threads_forum_tid') ORDER BY name",
				)
				.all() as { name: string }[];
			expect(extraIndexes.map((r) => r.name)).toEqual([
				"idx_checkin_history_date",
				"idx_forum_recommended_threads_forum_tid",
				"idx_forum_thread_types_forum",
			]);

			const droppedIndexes = db
				.prepare(
					"SELECT name FROM sqlite_master WHERE type='index' AND name IN ('idx_posts_forum_created', 'idx_threads_last_poster_id')",
				)
				.all() as { name: string }[];
			expect(droppedIndexes).toEqual([]);

			const ftsContentTable = db
				.prepare(
					"SELECT name FROM sqlite_master WHERE type='table' AND name = 'threads_fts_content'",
				)
				.all() as { name: string }[];
			expect(ftsContentTable).toEqual([]);

			const offsetRows = db
				.prepare("SELECT key, value FROM settings WHERE key LIKE 'stats.offset.%' ORDER BY key")
				.all() as { key: string; value: string }[];
			expect(offsetRows).toEqual([
				{ key: "stats.offset.total_members", value: "0" },
				{ key: "stats.offset.total_posts", value: "0" },
				{ key: "stats.offset.total_threads", value: "0" },
			]);

			// Verify external-content FTS5 triggers keep visible threads in sync and exclude sticky < 0.
			db.exec(
				"INSERT INTO forums (id, name) VALUES (1, 'F'); INSERT INTO users (id, username) VALUES (1, 'u1');",
			);
			db.exec(
				"INSERT INTO threads (id, forum_id, author_id, subject, sticky) VALUES (1, 1, 1, 'visible alpha', 0), (2, 1, 1, 'hidden alpha', -99);",
			);
			const matchIds = (q: string) =>
				(
					db
						.prepare("SELECT rowid FROM threads_fts WHERE threads_fts MATCH ? ORDER BY rowid")
						.all(q) as { rowid: number }[]
				).map((r) => r.rowid);
			expect(matchIds("alpha")).toEqual([1]);

			db.exec("UPDATE threads SET subject = 'visible beta' WHERE id = 1;");
			expect(matchIds("alpha")).toEqual([]);
			expect(matchIds("beta")).toEqual([1]);

			db.exec("UPDATE threads SET sticky = -1 WHERE id = 1;");
			expect(matchIds("beta")).toEqual([]);

			db.exec("UPDATE threads SET sticky = 0 WHERE id = 1;");
			expect(matchIds("beta")).toEqual([1]);

			db.exec("DELETE FROM threads WHERE id = 1;");
			expect(matchIds("beta")).toEqual([]);
			db.exec("DELETE FROM threads WHERE id = 2;");
			expect(matchIds("alpha")).toEqual([]);
		} finally {
			db.close();
		}
	});
});
