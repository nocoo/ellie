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
					"SELECT name FROM sqlite_master WHERE type='index' AND name IN ('users_email_normalized_uniq', 'idx_threads_forum_latest')",
				)
				.all() as { name: string }[];
			expect(expectedIndexes.map((row) => row.name).sort()).toEqual([
				"idx_threads_forum_latest",
				"users_email_normalized_uniq",
			]);
		} finally {
			db.close();
		}
	});
});
