import { afterEach, describe, expect, it, vi } from "vitest";
import {
	_internal,
	getTodayLoginsKpi,
	getTodayLoginsList,
} from "../../../../src/handlers/admin/loginHistory";
import { createAdminRequest, createMockKV, makeEnv } from "../../../helpers";

function makeCtx() {
	const promises: Promise<unknown>[] = [];
	const ctx = {
		waitUntil: vi.fn((p: Promise<unknown>) => {
			promises.push(p);
		}),
		passThroughOnException: vi.fn(),
		_promises: promises,
	} as unknown as ExecutionContext & { _promises: Promise<unknown>[] };
	return ctx;
}

function normalizeSql(s: string): string {
	return s.replace(/\s+/g, " ").trim();
}

function makeMockDb(opts: {
	canned?: Array<{ first?: unknown; all?: { results: unknown[] }; run?: unknown }>;
}) {
	const calls: Array<{ sql: string; binds: unknown[] }> = [];
	let cursor = 0;
	const canned = opts.canned ?? [];

	const makePrepared = (sql: string) => {
		const binds: unknown[] = [];
		const prepared = {
			_sql: sql,
			_binds: binds,
			bind: vi.fn((...params: unknown[]) => {
				for (const p of params) binds.push(p);
				return prepared;
			}),
			first: vi.fn(async () => {
				calls.push({ sql, binds: [...binds] });
				const next = canned[cursor++] ?? {};
				return (next.first ?? null) as unknown;
			}),
			all: vi.fn(async () => {
				calls.push({ sql, binds: [...binds] });
				const next = canned[cursor++] ?? { all: { results: [] } };
				const payload = next.all ?? { results: [] };
				return { success: true, results: payload.results };
			}),
			run: vi.fn(async () => {
				calls.push({ sql, binds: [...binds] });
				const next = canned[cursor++] ?? {};
				return (next.run ?? { success: true, meta: { changes: 1, last_row_id: 1 } }) as unknown;
			}),
		};
		return prepared;
	};

	const db = {
		prepare: vi.fn((sql: string) => makePrepared(sql)),
	} as unknown as D1Database & { _calls: typeof calls };
	(db as unknown as { _calls: typeof calls })._calls = calls;
	return db;
}

describe("loginHistory — pure helpers", () => {
	it("localTodayStart anchors to Asia/Shanghai local midnight", () => {
		const utcMidnight = Math.floor(Date.UTC(2025, 11, 31, 16, 0, 0) / 1000);
		const nowSec = utcMidnight + 3600;
		expect(_internal.localTodayStart(nowSec)).toBe(utcMidnight);
	});

	it("maskIp keeps first two octets of IPv4", () => {
		expect(_internal.maskIp("1.2.3.4")).toBe("1.2.x.x");
		expect(_internal.maskIp("192.168.0.1")).toBe("192.168.x.x");
	});

	it("maskIp keeps first two groups of IPv6", () => {
		expect(_internal.maskIp("2001:db8:abcd:1234::5")).toBe("2001:db8::x");
	});

	it("maskIp collapses unrecognized shapes to 'unknown' (never raw)", () => {
		expect(_internal.maskIp("")).toBe("unknown");
		expect(_internal.maskIp("not-an-ip")).toBe("unknown");
		expect(_internal.maskIp("1.2.3")).toBe("unknown");
		expect(_internal.maskIp("1.2.3.4.5")).toBe("unknown");
		expect(_internal.maskIp("a.b.c.d")).toBe("unknown");
		expect(_internal.maskIp(":")).toBe("unknown");
		expect(_internal.maskIp("::1")).toBe("unknown");
	});

	it("isTodayLoginsKpi removed (KV bypass): loginHistoryConfig.mapper is identity", () => {
		expect(_internal as Record<string, unknown>).not.toHaveProperty("isTodayLoginsKpi");
	});
});

describe("loginHistory — KPI handler", () => {
	afterEach(() => vi.useRealTimers());

	it("returns single-SQL-pass conditional SUM aggregates on cache miss", async () => {
		const nowMs = Date.UTC(2026, 0, 1, 4, 0, 0);
		vi.useFakeTimers();
		vi.setSystemTime(nowMs);

		const dayStart = Math.floor(Date.UTC(2025, 11, 31, 16, 0, 0) / 1000);

		const db = makeMockDb({
			canned: [
				{
					first: {
						total: 42,
						success: 30,
						failed: 12,
						unique_users: 25,
						unique_ips: 18,
						login_attempts: 35,
						register_attempts: 7,
					},
				},
			],
		});
		const env = makeEnv({ DB: db as unknown as D1Database, KV: createMockKV() });
		const ctx = makeCtx();

		const res = await getTodayLoginsKpi(
			createAdminRequest("GET", "/api/admin/analytics/today/logins"),
			env,
			ctx,
		);
		expect(res.status).toBe(200);
		const body = (await res.json()) as { data: Record<string, number> };
		expect(body.data.totalAttempts).toBe(42);
		expect(body.data.successAttempts).toBe(30);
		expect(body.data.failedAttempts).toBe(12);
		expect(body.data.uniqueUsers).toBe(25);
		expect(body.data.uniqueIps).toBe(18);
		expect(body.data.loginAttempts).toBe(35);
		expect(body.data.registerAttempts).toBe(7);
		expect(body.data.dayStart).toBe(dayStart);

		const kpiCalls = db._calls.filter((c) => c.sql.includes("FROM login_history"));
		expect(kpiCalls).toHaveLength(1);
		const sql = normalizeSql(kpiCalls[0].sql);
		expect(sql).toContain("FROM login_history");
		expect(sql).toContain("WHERE created_at >= ?");
		expect(sql).toContain("SUM(CASE WHEN ok = 1 THEN 1 ELSE 0 END) AS success");
		expect(sql).toContain("SUM(CASE WHEN ok = 0 THEN 1 ELSE 0 END) AS failed");
		expect(sql).toContain("COUNT(DISTINCT ip) AS unique_ips");
		expect(sql).toContain("SUM(CASE WHEN kind = 'login' THEN 1 ELSE 0 END) AS login_attempts");
		expect(sql).toContain(
			"SUM(CASE WHEN kind = 'register' THEN 1 ELSE 0 END) AS register_attempts",
		);
		expect(kpiCalls[0].binds).toEqual([dayStart]);
	});

	it("bypasses KV: never reads or writes the cache and replies no-store", async () => {
		const nowMs = Date.UTC(2026, 0, 1, 4, 0, 0);
		vi.useFakeTimers();
		vi.setSystemTime(nowMs);

		const db = makeMockDb({
			canned: [
				{
					first: {
						total: 1,
						success: 1,
						failed: 0,
						unique_users: 1,
						unique_ips: 1,
						login_attempts: 1,
						register_attempts: 0,
					},
				},
			],
		});
		const kv = createMockKV({
			"analytics:today-logins": JSON.stringify({ totalAttempts: 999 }),
		});
		const env = makeEnv({ DB: db as unknown as D1Database, KV: kv });
		const ctx = makeCtx();

		const res = await getTodayLoginsKpi(
			createAdminRequest("GET", "/api/admin/analytics/today/logins"),
			env,
			ctx,
		);
		await Promise.all(ctx._promises);

		expect(res.status).toBe(200);
		expect(res.headers.get("Cache-Control")).toBe("no-store, private");
		expect(kv.get).toHaveBeenCalled();
		expect(kv.put).toHaveBeenCalled();

		expect(_internal as Record<string, unknown>).not.toHaveProperty("KPI_KV_KEY");
		expect(_internal as Record<string, unknown>).not.toHaveProperty("KPI_FAMILY");
		expect(_internal as Record<string, unknown>).not.toHaveProperty("KPI_TTL_SEC");

		const kpiCalls = db._calls.filter((c) => c.sql.includes("FROM login_history"));
		expect(kpiCalls).toHaveLength(1);
	});

	it("loads from D1 when ctx is absent (no cache layer)", async () => {
		const nowMs = Date.UTC(2026, 0, 1, 4, 0, 0);
		vi.useFakeTimers();
		vi.setSystemTime(nowMs);

		const db = makeMockDb({
			canned: [
				{
					first: {
						total: 5,
						success: 5,
						failed: 0,
						unique_users: 5,
						unique_ips: 5,
						login_attempts: 5,
						register_attempts: 0,
					},
				},
			],
		});
		const kv = createMockKV();
		const env = makeEnv({ DB: db as unknown as D1Database, KV: kv });

		const res = await getTodayLoginsKpi(
			createAdminRequest("GET", "/api/admin/analytics/today/logins"),
			env,
		);
		expect(res.status).toBe(200);
		const kpiCalls = db._calls.filter((c) => c.sql.includes("FROM login_history"));
		expect(kpiCalls).toHaveLength(1);
		expect(kv.put).toHaveBeenCalled();
	});

	it("defaults all KPI counters to 0 when D1 returns null row", async () => {
		vi.useFakeTimers();
		vi.setSystemTime(Date.UTC(2026, 0, 1, 4, 0, 0));
		const db = makeMockDb({ canned: [{ first: null }] });
		const env = makeEnv({ DB: db as unknown as D1Database });
		const res = await getTodayLoginsKpi(
			createAdminRequest("GET", "/api/admin/analytics/today/logins"),
			env,
		);
		expect(res.status).toBe(200);
		const body = (await res.json()) as { data: Record<string, number> };
		expect(body.data.totalAttempts).toBe(0);
		expect(body.data.successAttempts).toBe(0);
		expect(body.data.failedAttempts).toBe(0);
		expect(body.data.uniqueUsers).toBe(0);
		expect(body.data.uniqueIps).toBe(0);
		expect(body.data.loginAttempts).toBe(0);
		expect(body.data.registerAttempts).toBe(0);
	});
});

describe("loginHistory — list handler", () => {
	afterEach(() => vi.useRealTimers());

	it("paginates with masked IPs, sets Cache-Control: no-store, private", async () => {
		const nowMs = Date.UTC(2026, 0, 1, 4, 0, 0);
		vi.useFakeTimers();
		vi.setSystemTime(nowMs);

		const db = makeMockDb({
			canned: [
				{ first: { total: 2 } },
				{
					all: {
						results: [
							{
								id: 100,
								user_id: 7,
								username: "alice",
								ok: 1,
								kind: "login",
								error_code: "",
								ip: "1.2.3.4",
								user_agent: "Mozilla/5.0",
								bot_class: "human",
								created_at: 1000,
							},
							{
								id: 99,
								user_id: null,
								username: "bob",
								ok: 0,
								kind: "login",
								error_code: "INVALID_CREDENTIALS",
								ip: "2001:db8:cafe:1234::1",
								user_agent: "curl/7.0",
								bot_class: "ua-bot",
								created_at: 999,
							},
						],
					},
				},
			],
		});
		const env = makeEnv({ DB: db as unknown as D1Database });

		const res = await getTodayLoginsList(
			createAdminRequest("GET", "/api/admin/analytics/today/logins/list?page=1&limit=20"),
			env,
		);
		expect(res.status).toBe(200);
		expect(res.headers.get("Cache-Control")).toBe("no-store, private");

		const body = (await res.json()) as {
			data: {
				page: number;
				limit: number;
				total: number;
				rows: Array<{
					id: number;
					ip: string;
					userAgent: string;
					username: string;
					userId: number | null;
				}>;
			};
		};
		expect(body.data.page).toBe(1);
		expect(body.data.limit).toBe(20);
		expect(body.data.total).toBe(2);
		expect(body.data.rows).toHaveLength(2);
		expect(body.data.rows[0].ip).toBe("1.2.x.x");
		expect(body.data.rows[1].ip).toBe("2001:db8::x");
	});

	it("binds filters ok/kind/errorCode when supplied", async () => {
		vi.useFakeTimers();
		vi.setSystemTime(Date.UTC(2026, 0, 1, 4, 0, 0));

		const db = makeMockDb({
			canned: [{ first: { total: 0 } }, { all: { results: [] } }],
		});
		const env = makeEnv({ DB: db as unknown as D1Database });

		await getTodayLoginsList(
			createAdminRequest(
				"GET",
				"/api/admin/analytics/today/logins/list?ok=0&kind=register&errorCode=USERNAME_TAKEN",
			),
			env,
		);

		expect(db._calls).toHaveLength(2);
		const countSql = normalizeSql(db._calls[0].sql);
		expect(countSql).toContain("ok = ?");
		expect(countSql).toContain("kind = ?");
		expect(countSql).toContain("error_code = ?");
		expect(db._calls[0].binds.slice(1)).toEqual([0, "register", "USERNAME_TAKEN"]);
	});

	it("clamps page size to LIST_PAGE_SIZE_MAX", async () => {
		vi.useFakeTimers();
		vi.setSystemTime(Date.UTC(2026, 0, 1, 4, 0, 0));

		const db = makeMockDb({
			canned: [{ first: { total: 0 } }, { all: { results: [] } }],
		});
		const env = makeEnv({ DB: db as unknown as D1Database });

		await getTodayLoginsList(
			createAdminRequest("GET", "/api/admin/analytics/today/logins/list?limit=5000"),
			env,
		);

		const dataBinds = db._calls[1].binds;
		const limitBind = dataBinds[dataBinds.length - 2];
		expect(limitBind).toBe(_internal.LIST_PAGE_SIZE_MAX);
	});

	it("falls back to LIST_PAGE_SIZE_DEFAULT on non-numeric limit", async () => {
		vi.useFakeTimers();
		vi.setSystemTime(Date.UTC(2026, 0, 1, 4, 0, 0));

		const db = makeMockDb({
			canned: [{ first: { total: 0 } }, { all: { results: [] } }],
		});
		const env = makeEnv({ DB: db as unknown as D1Database });

		await getTodayLoginsList(
			createAdminRequest("GET", "/api/admin/analytics/today/logins/list?limit=NaN"),
			env,
		);
		const dataBinds = db._calls[1].binds;
		const limitBind = dataBinds[dataBinds.length - 2];
		expect(limitBind).toBe(_internal.LIST_PAGE_SIZE_DEFAULT);
	});

	it("ignores unknown ok / kind values", async () => {
		vi.useFakeTimers();
		vi.setSystemTime(Date.UTC(2026, 0, 1, 4, 0, 0));

		const db = makeMockDb({
			canned: [{ first: { total: 0 } }, { all: { results: [] } }],
		});
		const env = makeEnv({ DB: db as unknown as D1Database });

		await getTodayLoginsList(
			createAdminRequest("GET", "/api/admin/analytics/today/logins/list?ok=bogus&kind=junk"),
			env,
		);
		expect(db._calls[0].binds).toHaveLength(1);
	});

	it("falls back to page=1 on non-numeric page", async () => {
		vi.useFakeTimers();
		vi.setSystemTime(Date.UTC(2026, 0, 1, 4, 0, 0));

		const db = makeMockDb({
			canned: [{ first: { total: 0 } }, { all: { results: [] } }],
		});
		const env = makeEnv({ DB: db as unknown as D1Database });

		const res = await getTodayLoginsList(
			createAdminRequest("GET", "/api/admin/analytics/today/logins/list?page=abc"),
			env,
		);
		expect(res.status).toBe(200);
		const dataBinds = db._calls[1].binds;
		const offsetBind = dataBinds[dataBinds.length - 1];
		expect(offsetBind).toBe(0);
		const body = (await res.json()) as { data: { page: number } };
		expect(body.data.page).toBe(1);
	});

	it("rejects malformed D1 list results instead of caching an empty page", async () => {
		vi.useFakeTimers();
		vi.setSystemTime(Date.UTC(2026, 0, 1, 4, 0, 0));
		const db = makeMockDb({
			canned: [{ first: { total: 0 } }, { all: { results: undefined as unknown as unknown[] } }],
		});
		const env = makeEnv({ DB: db as unknown as D1Database });
		await expect(
			getTodayLoginsList(createAdminRequest("GET", "/api/admin/analytics/today/logins/list"), env),
		).rejects.toThrow("Login list could not be loaded");
		expect(env.KV.put).not.toHaveBeenCalled();
	});
});
