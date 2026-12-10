import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getUserCheckins, setCheckinDay } from "../../../src/handlers/admin/checkin";
import { getTodayLoginsList } from "../../../src/handlers/admin/loginHistory";
import {
	getById as getReport,
	list as listReports,
	update as updateReport,
} from "../../../src/handlers/admin/report";
import { handleStats } from "../../../src/handlers/admin/stats";
import {
	dayLocalToIso,
	fillDaily,
	fillDailyByIso,
	loadAdminLogsList,
	loadAnalyticsCheckinTrend,
	loadAnalyticsForumDist,
	loadAnalyticsOverview,
	loadAnalyticsTrend,
	loadLoginsKpi,
	loadLoginsList,
	loadReportDetail,
	loadReportsList,
	loadStatsTotals,
	loadUserCheckins,
	localTodayIso,
	localTodayStart,
	maskIp,
	rangeDays,
	shanghaiDateLocal,
	shanghaiStart,
} from "../../../src/lib/admin-reports";
import { createAdminRequest } from "../../helpers";
import { readingFixture } from "./cache/thread-cache-fixture";

let f: ReturnType<typeof readingFixture>;
const DATE = "2026-09-17";

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date("2026-09-17T04:00:00Z"));
	f = readingFixture();
});

afterEach(() => {
	f.close();
	vi.useRealTimers();
});

function seedReport(id: number, overrides: Record<string, string | number> = {}) {
	f.insert("reports", {
		id,
		type: "post",
		target_id: 1,
		reporter_id: 10,
		reporter_name: "alice",
		reason: "spam",
		status: "pending",
		handler_name: "",
		created_at: id,
		...overrides,
	});
}

function seedLogin(id: number, overrides: Record<string, string | number | null> = {}) {
	f.insert("login_history", {
		id,
		user_id: 10,
		username: "alice",
		ok: 1,
		kind: "login",
		error_code: "",
		ip: "1.2.3.4",
		user_agent: "Mozilla/5.0",
		bot_class: "human",
		created_at: shanghaiStart(DATE) + 100 - id,
		...overrides,
	});
}

describe("lib/admin-reports — pure helpers", () => {
	it("computes Shanghai dates, daily fills, ranges, and masked IPs", () => {
		const start = shanghaiStart("2026-01-01");
		expect(localTodayStart(start + 120)).toBe(start);
		expect(localTodayIso(start + 120)).toBe("2026-01-01");
		expect(shanghaiDateLocal(start + 120)).toBe("2026-01-01");
		const dayLocal = Math.floor((start + 8 * 3600) / 86_400);
		expect(dayLocalToIso(dayLocal)).toBe("2026-01-01");
		expect(fillDaily([{ day_local: dayLocal, count: 3 }], 2, start + 60)).toEqual([
			{ date: "2025-12-31", count: 0 },
			{ date: "2026-01-01", count: 3 },
		]);
		expect(fillDailyByIso([{ date_local: "2026-01-01", count: 2 }], 2, start + 60)).toEqual([
			{ date: "2025-12-31", count: 0 },
			{ date: "2026-01-01", count: 2 },
		]);
		expect(rangeDays("7d")).toBe(7);
		expect(rangeDays("30d")).toBe(30);
		expect(rangeDays("90d")).toBe(90);
		expect(maskIp("10.20.30.40")).toBe("10.20.x.x");
		expect(maskIp("2001:db8:cafe::1")).toBe("2001:db8::x");
		expect(maskIp("bad")).toBe("unknown");
	});
});

describe("lib/admin-reports — direct D1 loaders", () => {
	it("loads report list, filtered empty list, and detail directly from D1 without KV", async () => {
		f.thread(1);
		f.post(1);
		seedReport(1, { status: "pending", type: "post" });
		seedReport(2, { status: "resolved", type: "thread", target_id: 1 });

		const pending = await loadReportsList(f.env, {
			status: "pending",
			type: null,
			reporterId: null,
			page: 1,
			limit: 20,
		});
		expect(pending.items.map((row) => row.id)).toEqual([1]);
		expect(pending.total).toBe(1);

		const empty = await loadReportsList(f.env, {
			status: "dismissed",
			type: null,
			reporterId: null,
			page: 1,
			limit: 20,
		});
		expect(empty.items).toEqual([]);
		expect(empty.total).toBe(0);

		const detail = await loadReportDetail(f.env, 2);
		expect(detail).toMatchObject({ id: 2, type: "thread", targetTitle: "Thread 1" });
		expect(await loadReportDetail(f.env, 999)).toBeNull();
		expect(f.env.KV.get).not.toHaveBeenCalled();
		expect(f.env.KV.put).not.toHaveBeenCalled();
	});

	it("loads logins KPI/list, checkins, stats totals, and admin logs with masked IPs", async () => {
		f.thread(1);
		seedLogin(1);
		seedLogin(2, { ok: 0, ip: "2001:db8:cafe::1", error_code: "INVALID_CREDENTIALS" });
		f.insert("user_checkins", {
			user_id: 10,
			total_days: 3,
			month_days: 2,
			streak_days: 1,
			reward_total: 0,
			last_reward: 0,
			mood: "",
			message: "",
			last_checkin_at: 1,
		});
		f.insert("checkin_history", {
			user_id: 10,
			date_local: DATE,
			mood: "",
			message: "",
			reward: 0,
			created_at: 1,
		});
		f.insert("admin_logs", {
			id: 1,
			admin_id: 1,
			admin_name: "admin",
			action: "ban_user",
			target_type: "user",
			target_id: 10,
			details: "{}",
			ip: "9.8.7.6",
			created_at: 10,
		});

		const logins = await loadLoginsList(f.env, {
			date: DATE,
			ok: null,
			kind: null,
			errorCode: null,
			page: 1,
			limit: 20,
		});
		expect(logins.rows.map((row) => row.ip)).toEqual(["1.2.x.x", "2001:db8::x"]);

		const kpi = await loadLoginsKpi(f.env, DATE);
		expect(kpi).toMatchObject({
			totalAttempts: 2,
			successAttempts: 1,
			failedAttempts: 1,
			uniqueUsers: 1,
			uniqueIps: 2,
		});

		const checkins = await loadUserCheckins(f.env, { userId: 10, from: DATE, to: DATE });
		expect(checkins).toMatchObject({
			userId: 10,
			username: "alice",
			checkin: { totalDays: 3, streakDays: 1 },
			truncated: false,
		});
		expect(checkins?.history).toHaveLength(1);
		expect(await loadUserCheckins(f.env, { userId: 9999, from: DATE, to: DATE })).toBeNull();

		const totals = await loadStatsTotals(f.env);
		expect(totals.source).toBe("stored-counters");

		const logs = await loadAdminLogsList(f.env, {
			adminId: null,
			action: null,
			targetType: null,
			targetId: null,
			startDate: null,
			endDate: null,
			page: 1,
			limit: 20,
		});
		expect(logs.items[0].ip).toBe("9.8.x.x");
		expect(f.env.KV.get).not.toHaveBeenCalled();
		expect(f.env.KV.put).not.toHaveBeenCalled();
	});

	it("loads analytics overview, trends for all metrics, forum dist, and checkin trend directly", async () => {
		const overview = await loadAnalyticsOverview(f.env, DATE);
		expect(overview.today).toEqual({ newUsers: 0, newThreads: 0, newPosts: 0, checkins: 0 });

		for (const metric of ["users", "threads", "posts", "checkins"] as const) {
			const trend = await loadAnalyticsTrend(f.env, { date: DATE, metric, range: "7d" });
			expect(trend.metric).toBe(metric);
			expect(trend.series).toHaveLength(7);
		}

		const dist = await loadAnalyticsForumDist(f.env, { date: DATE, range: "30d" });
		expect(dist).toEqual({ range: "30d", rows: [] });

		const checkinTrend = await loadAnalyticsCheckinTrend(f.env, { date: DATE, range: "90d" });
		expect(checkinTrend.series).toHaveLength(90);

		expect(f.env.KV.get).not.toHaveBeenCalled();
		expect(f.env.KV.put).not.toHaveBeenCalled();
	});

	it("handles historical dates before RECENT_TIME_INDEX_FLOOR without partial index predicates", async () => {
		const oldDate = "2020-01-15";
		const overview = await loadAnalyticsOverview(f.env, oldDate);
		expect(overview.today.newUsers).toBeGreaterThanOrEqual(0);
		const trend = await loadAnalyticsTrend(f.env, { date: oldDate, metric: "posts", range: "7d" });
		expect(trend.series).toHaveLength(7);
		const dist = await loadAnalyticsForumDist(f.env, { date: oldDate, range: "7d" });
		expect(dist.range).toBe("7d");
	});
});

describe("live handlers, auth gates, failures", () => {
	it("preserves no-store envelopes and immediately reflects writes without KV", async () => {
		seedReport(5, { status: "pending" });
		f.thread(1);
		f.post(1);
		const listed = await listReports(createAdminRequest("GET", "/api/admin/reports"), f.env);
		expect(listed.headers.get("Cache-Control")).toBe("no-store, private");
		const body = (await listed.json()) as { data: Array<{ id: number }>; meta: { total: number } };
		expect(body.data[0].id).toBe(5);
		expect(body.meta.total).toBe(1);

		const missing = await getReport(createAdminRequest("GET", "/api/admin/reports/404"), f.env);
		expect(missing.status).toBe(404);

		const updated = await updateReport(
			createAdminRequest("PATCH", "/api/admin/reports/5", {
				status: "resolved",
				handlerId: 1,
				handlerName: "admin",
			}),
			f.env,
		);
		expect(updated.status).toBe(200);

		const fresh = await getReport(createAdminRequest("GET", "/api/admin/reports/5"), f.env);
		expect(((await fresh.json()) as { data: { status: string } }).data.status).toBe("resolved");

		expect(
			(await handleStats(createAdminRequest("GET", "/api/admin/stats"), f.env)).headers.get(
				"Cache-Control",
			),
		).toBe("no-store, private");

		const logins = await getTodayLoginsList(
			createAdminRequest("GET", "/api/admin/analytics/today/logins/list"),
			f.env,
		);
		expect(logins.status).toBe(200);
		expect(((await logins.json()) as { data: { rows: unknown[] } }).data.rows).toEqual([]);

		f.sqlite.prepare("UPDATE users SET status = -99 WHERE id = 10").run();
		expect(
			(await getUserCheckins(createAdminRequest("GET", "/api/admin/users/10/checkins"), f.env))
				.status,
		).toBe(409);
		expect(
			(
				await setCheckinDay(
					createAdminRequest("PATCH", "/api/admin/users/10/checkins/2026-09-17", {
						checkedIn: true,
					}),
					f.env,
				)
			).status,
		).toBe(409);
	});

	it("propagates D1 failures instead of fabricating empty results", async () => {
		f.state.queryError = true;
		await expect(
			loadReportsList(f.env, {
				status: null,
				type: null,
				reporterId: null,
				page: 1,
				limit: 20,
			}),
		).rejects.toThrow("Report list could not be loaded");
		await expect(loadAnalyticsOverview(f.env, DATE)).rejects.toThrow(
			"Analytics overview could not be loaded",
		);
		await expect(loadUserCheckins(f.env, { userId: 10, from: DATE, to: DATE })).rejects.toThrow();
	});
});
