import { Database } from "bun:sqlite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { INIT_SQL } from "../../../src/test-support/init-sql";

const REPO_ROOT = resolve(__dirname, "../../../../..");
const WORKER_DIR = join(REPO_ROOT, "apps/worker");
const CF_BIN = join(REPO_ROOT, "node_modules/.bin/cf");
const D1_DATABASE_ID = "2b4bbcda-6a08-45bf-bbde-badfa4d73c8f";

let persistDir: string;
let cfSchema: SchemaRow[] = [];
let initSqlSchema: SchemaRow[] = [];

interface SchemaRow {
	type: string;
	name: string;
	tbl_name: string;
	sql: string | null;
}

function normalizeSql(sql: string | null): string {
	if (!sql) return "";
	return sql
		.replace(/\/\*[\s\S]*?\*\//g, " ")
		.replace(/--[^\n]*/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.toLowerCase();
}

function hashSchema(rows: SchemaRow[]): string {
	const canonical = rows
		.map((r) => `${r.type}\t${r.name}\t${r.tbl_name}\t${normalizeSql(r.sql)}`)
		.sort()
		.join("\n");
	return createHash("sha256").update(canonical).digest("hex");
}

function findD1SqliteFile(dir: string): string {
	const candidates: string[] = [];
	const walk = (d: string) => {
		for (const entry of readdirSync(d)) {
			const full = join(d, entry);
			const st = statSync(full);
			if (st.isDirectory()) walk(full);
			else if (st.isFile() && full.endsWith(".sqlite") && !full.endsWith("metadata.sqlite")) {
				candidates.push(full);
			}
		}
	};
	walk(dir);
	if (candidates.length === 0) {
		throw new Error(`no D1 SQLite file found under ${dir}`);
	}
	if (candidates.length > 1) {
		throw new Error(
			`expected exactly one D1 SQLite file, found ${candidates.length}: ${candidates.join(", ")}`,
		);
	}
	return candidates[0];
}

const SCHEMA_QUERY = `
	SELECT type, name, tbl_name, sql
	FROM sqlite_schema
	WHERE name NOT LIKE 'sqlite_%'
	  AND name NOT LIKE 'd1_%'
	  AND name NOT LIKE '_cf_%'
	ORDER BY type, name
`;

beforeAll(() => {
	if (!existsSync(CF_BIN)) {
		throw new Error(`cf bin not found at ${CF_BIN}`);
	}

	persistDir = mkdtempSync(join(tmpdir(), "ellie-init-sql-equiv-"));

	const migrate = spawnSync(
		CF_BIN,
		["d1", "migrations", "apply", D1_DATABASE_ID, "--local", "--persist-to", persistDir],
		{
			cwd: WORKER_DIR,
			encoding: "utf8",
			env: { ...process.env, CI: "true" },
			input: "",
			maxBuffer: 64 * 1024 * 1024,
		},
	);
	if (migrate.status !== 0) {
		throw new Error(
			`cf d1 migrations apply failed (status=${migrate.status}):\nstdout: ${migrate.stdout}\nstderr: ${migrate.stderr}`,
		);
	}

	const sqlitePath = findD1SqliteFile(persistDir);
	const cfDb = new Database(sqlitePath, { readonly: true });
	try {
		cfSchema = cfDb.prepare(SCHEMA_QUERY).all() as SchemaRow[];
	} finally {
		cfDb.close();
	}

	const initDb = new Database(":memory:");
	try {
		initDb.exec(INIT_SQL);
		initSqlSchema = initDb.prepare(SCHEMA_QUERY).all() as SchemaRow[];
	} finally {
		initDb.close();
	}
}, 60_000);

afterAll(() => {
	if (persistDir) rmSync(persistDir, { recursive: true, force: true });
});

test("cf-applied schema is non-empty (sanity)", () => {
	expect(cfSchema.length).toBeGreaterThan(10);
});

test("INIT_SQL-applied schema is non-empty (sanity)", () => {
	expect(initSqlSchema.length).toBeGreaterThan(10);
});

test("INIT_SQL produces the same set of (type, name) objects as cf d1 migrations", () => {
	const cfKeys = cfSchema.map((r) => `${r.type}:${r.name}`).sort();
	const initKeys = initSqlSchema.map((r) => `${r.type}:${r.name}`).sort();
	if (cfKeys.join("|") !== initKeys.join("|")) {
		const onlyInCf = cfKeys.filter((k) => !initKeys.includes(k));
		const onlyInInit = initKeys.filter((k) => !cfKeys.includes(k));
		console.error("Schema object diff:");
		console.error("  Only in cf:", onlyInCf);
		console.error("  Only in INIT_SQL:", onlyInInit);
	}
	expect(initKeys).toEqual(cfKeys);
});

test("INIT_SQL produces an equivalent (normalized) schema hash to cf d1 migrations", () => {
	const cfHash = hashSchema(cfSchema);
	const initHash = hashSchema(initSqlSchema);
	if (cfHash !== initHash) {
		const byKey = new Map<string, { cf?: string; init?: string }>();
		for (const r of cfSchema) {
			byKey.set(`${r.type}:${r.name}`, {
				...(byKey.get(`${r.type}:${r.name}`) ?? {}),
				cf: normalizeSql(r.sql),
			});
		}
		for (const r of initSqlSchema) {
			byKey.set(`${r.type}:${r.name}`, {
				...(byKey.get(`${r.type}:${r.name}`) ?? {}),
				init: normalizeSql(r.sql),
			});
		}
		const diffs: string[] = [];
		for (const [key, { cf, init }] of byKey) {
			if (cf !== init) {
				diffs.push(`${key}:\n  cf  : ${cf}\n  init: ${init}`);
			}
		}
		console.error(`Schema content diff (${diffs.length} objects differ):`);
		for (const d of diffs.slice(0, 5)) console.error(d);
		if (diffs.length > 5) console.error(`  … ${diffs.length - 5} more`);
	}
	expect(initHash).toBe(cfHash);
});
