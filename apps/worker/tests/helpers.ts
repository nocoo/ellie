// Shared test utilities for Cloudflare Worker tests

import { vi } from "vitest";
import type { Env } from "../src/lib/env";

// ─── Constants ─────────────────────────────────────────────
export const TEST_API_KEY = "test-api-key";
export const TEST_ADMIN_API_KEY = "test-admin-api-key";
export const TEST_JWT_SECRET = "test-secret-key-for-jwt-hs256";
export const TEST_CAP_SECRET = "test-cap-secret-16";
export const TEST_CAP_TOKEN = "test-cap-token";

// ─── Env Factory ───────────────────────────────────────────

/**
 * Create a mock KVNamespace for testing.
 * Returns a simple in-memory store with get/put/delete methods.
 */
export function createMockKV(initialData: Record<string, string> = {}) {
	const store = new Map<string, string>(Object.entries(initialData));
	const metadata = new Map<string, unknown>();
	const expiration = new Map<string, number>();
	const read = (key: string, type?: string) => {
		const raw = store.get(key) ?? null;
		if (raw === null || type !== "json") return raw;
		try {
			return JSON.parse(raw);
		} catch {
			return null;
		}
	};
	return {
		get: vi.fn(async (key: string | string[], type?: string) =>
			Array.isArray(key) ? new Map(key.map((name) => [name, read(name, type)])) : read(key, type),
		),
		put: vi.fn(async (key: string, value: string, options?: KVNamespacePutOptions) => {
			store.set(key, value);
			metadata.set(key, options?.metadata ?? null);
			if (options?.expirationTtl)
				expiration.set(key, Math.floor(Date.now() / 1000) + options.expirationTtl);
			else if (options?.expiration) expiration.set(key, options.expiration);
			else expiration.delete(key);
		}),
		delete: vi.fn(async (key: string) => {
			store.delete(key);
		}),
		getWithMetadata: vi.fn(async (key: string, type?: string) => ({
			value: read(key, type),
			metadata: metadata.get(key) ?? null,
		})),
		// Minimal `list` — returns all keys whose name starts with `prefix`,
		// sorted by name (Cloudflare KV is byte-ordered). Pagination is
		// honored if `limit` is provided. `cursor` is the next start key.
		list: vi.fn(async (opts: { prefix?: string; cursor?: string; limit?: number } = {}) => {
			const prefix = opts.prefix ?? "";
			const limit = opts.limit ?? 1000;
			const all = Array.from(store.keys())
				.filter((k) => k.startsWith(prefix))
				.sort();
			const next = opts.cursor ? all.findIndex((k) => k > (opts.cursor as string)) : 0;
			const startIdx = next < 0 ? all.length : next;
			const slice = all.slice(startIdx, startIdx + limit);
			const list_complete = startIdx + slice.length >= all.length;
			return {
				keys: slice.map((name) => ({
					name,
					expiration: expiration.get(name),
					metadata: metadata.get(name),
				})),
				list_complete,
				cursor: list_complete ? "" : slice[slice.length - 1],
			};
		}),
	} as unknown as KVNamespace;
}

/**
 * Create a mock ExecutionContext for testing.
 * waitUntil() is a no-op that collects promises for inspection.
 */
export function createMockCtx() {
	const waitUntilPromises: Promise<unknown>[] = [];
	return {
		waitUntil: vi.fn((promise: Promise<unknown>) => {
			waitUntilPromises.push(promise);
		}),
		passThroughOnException: vi.fn(() => {}),
		_waitUntilPromises: waitUntilPromises,
	} as unknown as ExecutionContext & { _waitUntilPromises: Promise<unknown>[] };
}

export function makeEnv(overrides?: Partial<Env>): Env {
	const cap = new CapMemoryStore();
	const env: Env = {
		API_KEY: TEST_API_KEY,
		ADMIN_API_KEY: TEST_ADMIN_API_KEY,
		DB: cap.asD1(),
		ENVIRONMENT: "test",
		JWT_SECRET: TEST_JWT_SECRET,
		KV: createMockKV(),
		CAP_SECRET: TEST_CAP_SECRET,
		...overrides,
	};
	if (overrides?.DB) attachCapSql(env.DB, cap);
	return env;
}

export class CapMemoryStore {
	readonly tokens = new Map<string, number>();
	readonly nonces = new Map<string, number>();
	readonly ipWindows = new Map<string, { windowStart: number; count: number }>();

	constructor(seedTokens: string[] = [TEST_CAP_TOKEN]) {
		const expiresAt = Date.now() + 1_200_000;
		for (const token of seedTokens) this.tokens.set(token, expiresAt);
	}

	asD1(): D1Database {
		return {
			prepare: vi.fn((sql: string) => this.prepare(sql)),
			batch: vi.fn(async () => []),
		} as unknown as D1Database;
	}

	prepare(sql: string): D1PreparedStatement {
		const execFirst = async (params: unknown[]) => this.execFirst(sql, params);
		const execRun = async (params: unknown[]) => this.execRun(sql, params);
		return {
			bind: (...params: unknown[]) => ({
				first: () => execFirst(params),
				run: () => execRun(params),
				all: async () => ({ success: true, results: [], meta: {} }),
			}),
			first: () => execFirst([]),
			run: () => execRun([]),
			all: async () => ({ success: true, results: [], meta: {} }),
		} as unknown as D1PreparedStatement;
	}

	private execFirst(sql: string, params: unknown[]): unknown {
		if (sql.includes("DELETE FROM cap_tokens")) {
			const token = String(params[0] ?? "");
			const now = Number(params[1] ?? 0);
			const expiresAt = this.tokens.get(token);
			if (expiresAt != null && expiresAt > now) {
				this.tokens.delete(token);
				return { token };
			}
			return null;
		}
		if (sql.includes("INSERT INTO cap_challenge_ip")) {
			const ip = String(params[0] ?? "");
			const windowStart = Number(params[1] ?? 0);
			const previous = this.ipWindows.get(ip);
			const count = previous && previous.windowStart === windowStart ? previous.count + 1 : 1;
			this.ipWindows.set(ip, { windowStart, count });
			return { count };
		}
		return null;
	}

	private ok(changes: number): D1Result {
		return { success: true, results: [], meta: { changes, last_row_id: 0, duration: 0 } };
	}

	private deleteExpired(map: Map<string, number>, cutoff: number): D1Result {
		let changes = 0;
		for (const [key, expiresAt] of [...map]) {
			if (expiresAt <= cutoff) {
				map.delete(key);
				changes += 1;
			}
		}
		return this.ok(changes);
	}

	private execRun(sql: string, params: unknown[]): D1Result {
		if (sql.includes("DELETE FROM cap_tokens") && !sql.includes("RETURNING")) {
			return this.deleteExpired(this.tokens, Number(params[0] ?? 0));
		}
		if (sql.includes("DELETE FROM cap_nonces")) {
			return this.deleteExpired(this.nonces, Number(params[0] ?? 0));
		}
		if (sql.includes("DELETE FROM cap_challenge_ip")) {
			const windowStart = Number(params[0] ?? 0);
			let changes = 0;
			for (const [ip, row] of [...this.ipWindows]) {
				if (row.windowStart < windowStart) {
					this.ipWindows.delete(ip);
					changes += 1;
				}
			}
			return this.ok(changes);
		}
		if (sql.includes("INSERT INTO cap_nonces")) {
			const signature = String(params[0] ?? "");
			if (this.nonces.has(signature)) {
				throw new Error("UNIQUE constraint failed: cap_nonces.signature_hex");
			}
			this.nonces.set(signature, Number(params[1] ?? 0));
		} else if (sql.includes("INSERT INTO cap_tokens")) {
			this.tokens.set(String(params[0] ?? ""), Number(params[1] ?? 0));
		}
		return this.ok(1);
	}
}

const CAP_SQL = /cap_tokens|cap_nonces|cap_challenge_ip/;

export function attachCapSql(
	db: D1Database,
	store: CapMemoryStore = new CapMemoryStore(),
): CapMemoryStore {
	const prepare = db.prepare as ((sql: string) => D1PreparedStatement) & {
		getMockImplementation?: () => ((sql: string) => D1PreparedStatement) | undefined;
		mockImplementation?: (fn: (sql: string) => D1PreparedStatement) => unknown;
	};
	if (typeof prepare?.mockImplementation === "function") {
		const previous = prepare.getMockImplementation?.();
		prepare.mockImplementation((sql: string) => {
			if (CAP_SQL.test(sql)) return store.prepare(sql);
			if (previous) return previous(sql);
			throw new Error(`unexpected SQL: ${sql}`);
		});
		return store;
	}
	if (typeof prepare === "function") {
		(db as { prepare: (sql: string) => D1PreparedStatement }).prepare = (sql: string) => {
			if (CAP_SQL.test(sql)) return store.prepare(sql);
			return prepare(sql);
		};
	}
	return store;
}

export function wrapDbWithCapStore(
	db: D1Database,
	store: CapMemoryStore = new CapMemoryStore(),
): { db: D1Database; cap: CapMemoryStore } {
	attachCapSql(db, store);
	return { db, cap: store };
}

// ─── D1 Row Factories ──────────────────────────────────────

export function makeD1ForumRow(overrides?: Record<string, unknown>) {
	return {
		id: 1,
		parent_id: 0,
		name: "Test Forum",
		description: "A test forum",
		icon: "icon.png",
		display_order: 1,
		threads: 10,
		posts: 100,
		type: "forum",
		status: 1,
		visibility: "public",
		moderators: "",
		last_thread_id: 42,
		last_post_at: 1711540800,
		last_poster: "alice",
		last_poster_id: 10,
		last_thread_subject: "Latest Thread",
		// JOIN result field (for JOIN approach)
		last_poster_avatar: "",
		...overrides,
	};
}

export function makeD1ThreadRow(overrides?: Record<string, unknown>) {
	return {
		id: 1,
		forum_id: 1,
		author_id: 10,
		author_name: "alice",
		subject: "Test Thread",
		created_at: 1711540800,
		last_post_at: 1711544400,
		last_poster: "bob",
		last_poster_id: 20,
		replies: 5,
		views: 100,
		closed: 0,
		sticky: 0,
		digest: 0,
		special: 0,
		highlight: 0,
		recommends: 0,
		type_name: "",
		post_table_id: 1, // internal field — should NOT appear in output
		is_author_first_thread: 0, // derived column — default not first thread
		// JOIN result fields (for JOIN approach)
		author_avatar: "",
		last_poster_avatar: "",
		...overrides,
	};
}

export function makeD1PostRow(overrides?: Record<string, unknown>) {
	return {
		id: 1,
		thread_id: 1,
		forum_id: 1,
		author_id: 10,
		author_name: "alice",
		content: "<p>Test post content</p>",
		created_at: 1711540800,
		is_first: 1,
		position: 1,
		...overrides,
	};
}

export function makeD1UserRow(overrides?: Record<string, unknown>) {
	return {
		id: 123,
		username: "testuser",
		email: "test@example.com",
		avatar_path: "avatars/test.jpg",
		status: 0,
		role: 0,
		reg_date: 1711540800,
		last_login: 1711544400,
		threads: 10,
		posts: 50,
		credits: 100,
		...overrides,
	};
}

export function makeD1AttachmentRow(overrides?: Record<string, unknown>) {
	return {
		id: 1,
		thread_id: 1,
		post_id: 1,
		author_id: 10,
		filename: "test.jpg",
		file_path: "/attachments/test.jpg",
		file_size: 12345,
		is_image: 1,
		width: 800,
		has_thumb: 1,
		downloads: 0,
		created_at: 1711540800,
		...overrides,
	};
}

// ─── JWT Helpers ───────────────────────────────────────────
// Kept for non-admin tests that still use JWT auth (e.g., public API endpoints)

import { createJwt } from "../src/lib/jwt";

export async function createJwtForRole(
	role: number,
	userId = 1,
	secret = TEST_JWT_SECRET,
): Promise<string> {
	return createJwt(
		{
			userId,
			role,
			exp: Math.floor(Date.now() / 1000) + 3600,
		},
		secret,
	);
}

// ─── Request Factories ─────────────────────────────────────

/**
 * Create an admin request with X-API-Key header.
 * Admin endpoints are authenticated by Key B at the router level — no JWT needed.
 */
export function createAdminRequest(method: string, path: string, body?: unknown): Request {
	const headers: Record<string, string> = {
		"X-API-Key": TEST_ADMIN_API_KEY,
		"Content-Type": "application/json",
	};
	return new Request(`https://api.example.com${path}`, {
		method,
		headers,
		...(body !== undefined ? { body: JSON.stringify(body) } : {}),
	});
}

// ─── Mock DB Builder ───────────────────────────────────────

/**
 * Create a configurable mock D1Database that tracks SQL calls.
 *
 * Usage:
 *   const { db, calls } = createMockDb({
 *     firstResults: { "SELECT * FROM forums WHERE id": makeD1ForumRow() },
 *     allResults: { "SELECT * FROM forums ORDER": [makeD1ForumRow()] },
 *   });
 */
export function createMockDb(config?: {
	/** Map of SQL substring -> result for .first() calls */
	firstResults?: Record<string, unknown>;
	/** Map of SQL substring -> results array for .all() calls */
	allResults?: Record<string, unknown[]>;
	/** Map of SQL substring -> result for .run() calls */
	runResults?: Record<string, unknown>;
}) {
	const calls: { sql: string; params: unknown[] }[] = [];
	const batchCalls: unknown[][] = [];

	// Two-pass substring match so `"SELECT * FROM <table>"` keys keep working
	// after handlers migrated to explicit-column selects (live-COUNT subqueries
	// on admin forums/threads/users). Pass 1: direct `sql.includes(key)` for the
	// exact key. Pass 2: if the key starts with `SELECT * `, also try
	// `sql.includes(key.slice("SELECT * ".length))` so tests can keep using the
	// generic key for both `SELECT *` and explicit-column variants of the same
	// table read. Direct matches always win; the fallback only fires when no
	// direct match is found, preserving the more-specific `SELECT id FROM ...`
	// merge target lookup.
	function resolveFirst(val: unknown, params: unknown[]): unknown {
		return typeof val === "function" ? (val as (p: unknown[]) => unknown)(params) : val;
	}
	function matchFirst(sql: string, params: unknown[]): unknown {
		if (!config?.firstResults) return null;
		for (const [key, val] of Object.entries(config.firstResults)) {
			if (sql.includes(key)) return resolveFirst(val, params);
		}
		for (const [key, val] of Object.entries(config.firstResults)) {
			if (key.startsWith("SELECT * ") && sql.includes(key.slice("SELECT * ".length))) {
				return resolveFirst(val, params);
			}
		}
		return null;
	}
	function matchAll(sql: string): unknown[] | null {
		if (!config?.allResults) return null;
		for (const [key, val] of Object.entries(config.allResults)) {
			if (sql.includes(key)) return val;
		}
		for (const [key, val] of Object.entries(config.allResults)) {
			if (key.startsWith("SELECT * ") && sql.includes(key.slice("SELECT * ".length))) {
				return val;
			}
		}
		return null;
	}
	function matchRun(sql: string): unknown {
		if (!config?.runResults) return null;
		for (const [key, val] of Object.entries(config.runResults)) {
			if (sql.includes(key)) return val;
		}
		return null;
	}

	const db = {
		prepare: vi.fn((sql: string) => {
			return {
				__sql: sql,
				bind: vi.fn((...params: unknown[]) => {
					calls.push({ sql, params });
					return {
						__sql: sql,
						first: vi.fn(async () => matchFirst(sql, params)),
						all: vi.fn(async () => {
							const r = matchAll(sql);
							return { success: true, results: r ?? [], meta: {} };
						}),
						run: vi.fn(async () => {
							return matchRun(sql) ?? { success: true, meta: { last_row_id: 1, changes: 1 } };
						}),
					};
				}),
				// Also support parameterless calls
				first: vi.fn(async () => {
					calls.push({ sql, params: [] });
					return matchFirst(sql, []);
				}),
				all: vi.fn(async () => {
					calls.push({ sql, params: [] });
					const r = matchAll(sql);
					return { success: true, results: r ?? [], meta: {} };
				}),
				run: vi.fn(async () => {
					calls.push({ sql, params: [] });
					return matchRun(sql) ?? { success: true, meta: { last_row_id: 1, changes: 1 } };
				}),
			} as unknown as D1PreparedStatement;
		}),
		batch: vi.fn(async (stmts: unknown[]) => {
			batchCalls.push(stmts);
			return Promise.all(
				stmts.map(async (value) => {
					const stmt = value as D1PreparedStatement & { __sql?: string };
					const rows = /^\s*SELECT\b/i.test(stmt.__sql ?? "") ? await stmt.all() : null;
					return {
						success: true,
						results: rows?.results ?? [],
						meta: { changes: 1, last_row_id: 1 },
					};
				}),
			);
		}),
	} as unknown as D1Database;

	return { db, calls, batchCalls };
}

/**
 * Create a mock R2Bucket for testing.
 * Provides basic put/get/delete methods with optional behavior overrides.
 */
export function createMockR2(config?: {
	/** Throw error on put */
	putError?: Error;
	/** Stored objects (key -> ArrayBuffer) */
	objects?: Map<string, ArrayBuffer>;
}) {
	const store = config?.objects ?? new Map<string, ArrayBuffer>();
	const metaStore = new Map<string, { httpMetadata?: { contentType?: string } }>();
	const putCalls: {
		key: string;
		body: ArrayBuffer;
		options?: { httpMetadata?: { contentType?: string } };
	}[] = [];
	return {
		put: vi.fn(
			async (
				key: string,
				body: ArrayBuffer | ReadableStream | string,
				options?: { httpMetadata?: { contentType?: string } },
			) => {
				if (config?.putError) throw config.putError;
				const buffer =
					body instanceof ArrayBuffer ? body : new TextEncoder().encode(body as string).buffer;
				store.set(key, buffer as ArrayBuffer);
				if (options) metaStore.set(key, options);
				putCalls.push({ key, body: buffer as ArrayBuffer, options });
				return { key, size: (buffer as ArrayBuffer).byteLength };
			},
		),
		get: vi.fn(async (key: string) => {
			const data = store.get(key);
			if (!data) return null;
			const meta = metaStore.get(key);
			return {
				body: new ReadableStream({
					start(controller) {
						controller.enqueue(new Uint8Array(data));
						controller.close();
					},
				}),
				arrayBuffer: async () => data,
				httpMetadata: meta?.httpMetadata,
			};
		}),
		delete: vi.fn(async (key: string) => {
			store.delete(key);
		}),
		_putCalls: putCalls,
	} as unknown as R2Bucket & {
		_putCalls: {
			key: string;
			body: ArrayBuffer;
			options?: { httpMetadata?: { contentType?: string } };
		}[];
	};
}
