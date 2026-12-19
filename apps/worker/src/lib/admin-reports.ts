import type { CheckinHistoryEntry, UserCheckin } from "@ellie/types";
import { RECENT_TIME_INDEX_FLOOR } from "./crud";
import type { Env } from "./env";

export const LIST_PAGE_SIZE_MAX = 100;
export const LIST_PAGE_SIZE_DEFAULT = 20;
export const FORUM_DIST_LIMIT = 50;
export const MAX_HISTORY_ROWS = 1000;
export const ALLOWED_RANGES = ["7d", "30d", "90d"] as const;
export const ALLOWED_METRICS = ["users", "threads", "posts", "checkins"] as const;

export type AnalyticsRange = (typeof ALLOWED_RANGES)[number];
export type AnalyticsMetric = (typeof ALLOWED_METRICS)[number];

const OFFSET = 8 * 3600;
const DAY = 86_400;

const REPORT_JOIN_COLUMNS = `
	r.id, r.type, r.target_id, r.reporter_id, r.reporter_name,
	r.reason, r.status, r.handler_id, r.handler_name, r.handled_at, r.created_at,
	CASE WHEN r.type = 'post' THEN p.thread_id WHEN r.type = 'thread' THEN t.id ELSE NULL END AS thread_id,
	CASE WHEN r.type = 'post' THEN tp.subject WHEN r.type = 'thread' THEN t.subject ELSE NULL END AS target_title,
	CASE WHEN r.type = 'user' THEN u.username ELSE NULL END AS target_name
`
	.replace(/\s+/g, " ")
	.trim();

const REPORT_JOIN_FROM = `
	FROM reports r
	LEFT JOIN posts p ON r.type = 'post' AND r.target_id = p.id
	LEFT JOIN threads tp ON r.type = 'post' AND p.thread_id = tp.id
	LEFT JOIN threads t ON r.type = 'thread' AND r.target_id = t.id
	LEFT JOIN users u ON r.type = 'user' AND r.target_id = u.id
`
	.replace(/\s+/g, " ")
	.trim();

const ADMIN_LOG_COLUMNS =
	"id, admin_id, admin_name, action, target_type, target_id, details, ip, created_at";

export function localTodayStart(now: number): number {
	return Math.floor((now + OFFSET) / DAY) * DAY - OFFSET;
}

export function dayLocalToIso(dayLocal: number): string {
	const d = new Date(dayLocal * DAY * 1000);
	return `${d.getUTCFullYear().toString().padStart(4, "0")}-${(d.getUTCMonth() + 1).toString().padStart(2, "0")}-${d.getUTCDate().toString().padStart(2, "0")}`;
}

export function localTodayIso(nowSec: number): string {
	return dayLocalToIso(Math.floor((localTodayStart(nowSec) + OFFSET) / DAY));
}

export function shanghaiDateLocal(nowSec: number): string {
	return localTodayIso(nowSec);
}

export function shanghaiStart(date: string): number {
	const [y, m, d] = date.split("-").map(Number);
	return Math.floor(Date.UTC(y, m - 1, d) / 1000) - OFFSET;
}

export function fillDaily(
	rows: Array<{ day_local: number; count: number }>,
	days: number,
	nowSec: number,
): Array<{ date: string; count: number }> {
	const todayLocal = Math.floor((localTodayStart(nowSec) + OFFSET) / DAY);
	const byDay = new Map(rows.map((row) => [row.day_local, row.count]));
	return Array.from({ length: days }, (_, i) => {
		const day = todayLocal - (days - 1) + i;
		return { date: dayLocalToIso(day), count: byDay.get(day) ?? 0 };
	});
}

export function fillDailyByIso(
	rows: Array<{ date_local: string; count: number }>,
	days: number,
	nowSec: number,
): Array<{ date: string; count: number }> {
	const todayLocal = Math.floor((localTodayStart(nowSec) + OFFSET) / DAY);
	const byDay = new Map(rows.map((row) => [row.date_local, row.count]));
	return Array.from({ length: days }, (_, i) => {
		const iso = dayLocalToIso(todayLocal - (days - 1) + i);
		return { date: iso, count: byDay.get(iso) ?? 0 };
	});
}

export function rangeDays(range: AnalyticsRange): number {
	return range === "7d" ? 7 : range === "30d" ? 30 : 90;
}

export function maskIp(ip: string): string {
	if (ip?.includes(".")) {
		const parts = ip.split(".");
		if (parts.length === 4 && parts.every((part) => part.length > 0 && /^\d+$/.test(part)))
			return `${parts[0]}.${parts[1]}.x.x`;
	}
	if (ip?.includes(":")) {
		const parts = ip.split(":");
		if (parts.length >= 3 && parts[0].length > 0 && parts[1].length > 0)
			return `${parts[0]}:${parts[1]}::x`;
	}
	return "unknown";
}

function toReport(row: Record<string, unknown>) {
	return {
		id: row.id as number,
		type: row.type as string,
		targetId: row.target_id as number,
		reporterId: row.reporter_id as number,
		reporterName: row.reporter_name as string,
		reason: row.reason as string,
		status: row.status as string,
		handlerId: row.handler_id as number | null,
		handlerName: row.handler_name as string,
		handledAt: row.handled_at as number | null,
		createdAt: row.created_at as number,
		threadId: (row.thread_id as number | null) ?? null,
		targetTitle: (row.target_title as string | null) ?? null,
		targetName: (row.target_name as string | null) ?? null,
	};
}

function toAdminLog(row: Record<string, unknown>) {
	return {
		id: row.id as number,
		adminId: row.admin_id as number,
		adminName: row.admin_name as string,
		action: row.action as string,
		targetType: row.target_type as string,
		targetId: row.target_id as number | null,
		details: row.details as string,
		ip: maskIp(String(row.ip ?? "")),
		createdAt: row.created_at as number,
	};
}

function toUserCheckin(row: {
	user_id: number;
	total_days: number;
	month_days: number;
	streak_days: number;
	reward_total: number;
	last_reward: number;
	mood: string;
	message: string;
	last_checkin_at: number;
}): UserCheckin {
	return {
		userId: row.user_id,
		totalDays: row.total_days,
		monthDays: row.month_days,
		streakDays: row.streak_days,
		rewardTotal: row.reward_total,
		lastReward: row.last_reward,
		mood: row.mood,
		message: row.message,
		lastCheckinAt: row.last_checkin_at,
	};
}

function requireAll<T>(result: { success?: boolean; results?: T[] }, message: string): T[] {
	if (!result.success || !Array.isArray(result.results)) throw new Error(message);
	return result.results;
}

function requireBatch(
	results: Array<{ success?: boolean }>,
	expected: number,
	message: string,
): void {
	if (results.length < expected || results.some((row) => !row.success)) throw new Error(message);
}

function countOf(row: { cnt?: number; total?: number } | null | undefined): number {
	return Number(row?.cnt ?? row?.total ?? 0);
}

function buildFilters(pairs: readonly [string, unknown][]): {
	conditions: string[];
	binds: unknown[];
} {
	const conditions: string[] = [];
	const binds: unknown[] = [];
	for (const [clause, value] of pairs) {
		if (value !== null) {
			conditions.push(clause);
			binds.push(value);
		}
	}
	return { conditions, binds };
}

export interface ReportsListParams {
	status: string | null;
	type: string | null;
	reporterId: number | null;
	page: number;
	limit: number;
}

export async function loadReportsList(env: Env, params: ReportsListParams) {
	const { conditions, binds } = buildFilters([
		["r.status = ?", params.status],
		["r.type = ?", params.type],
		["r.reporter_id = ?", params.reporterId],
	]);
	const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
	const { page, limit } = params;
	const [countRow, result] = await Promise.all([
		env.DB.prepare(`SELECT COUNT(*) as total FROM reports r ${where}`)
			.bind(...binds)
			.first<{ total: number }>(),
		env.DB.prepare(
			`SELECT ${REPORT_JOIN_COLUMNS} ${REPORT_JOIN_FROM} ${where} ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
		)
			.bind(...binds, limit, (page - 1) * limit)
			.all(),
	]);
	return {
		items: requireAll(result, "Report list could not be loaded").map((row) =>
			toReport(row as Record<string, unknown>),
		),
		total: countOf(countRow),
		page,
		limit,
	};
}

export async function loadReportDetail(env: Env, id: number) {
	const row = await env.DB.prepare(
		`SELECT ${REPORT_JOIN_COLUMNS} ${REPORT_JOIN_FROM} WHERE r.id = ?`,
	)
		.bind(id)
		.first();
	return row ? toReport(row as Record<string, unknown>) : null;
}

export async function loadAnalyticsOverview(env: Env, date: string) {
	const nowSec = shanghaiStart(date);
	const recent = nowSec >= RECENT_TIME_INDEX_FLOOR;
	const results = await env.DB.batch([
		env.DB.prepare(
			`SELECT COUNT(*) AS cnt FROM users WHERE ${recent ? `reg_date >= ${RECENT_TIME_INDEX_FLOOR} AND ` : ""}reg_date >= ?`,
		).bind(nowSec),
		env.DB.prepare(
			`SELECT COUNT(*) AS cnt FROM threads WHERE ${recent ? `created_at >= ${RECENT_TIME_INDEX_FLOOR} AND ` : ""}created_at >= ?`,
		).bind(nowSec),
		env.DB.prepare(
			`SELECT COUNT(*) AS cnt FROM posts WHERE ${recent ? `created_at >= ${RECENT_TIME_INDEX_FLOOR} AND ` : ""}created_at >= ?`,
		).bind(nowSec),
		env.DB.prepare("SELECT COUNT(*) AS cnt FROM checkin_history WHERE date_local = ?").bind(date),
	]);
	requireBatch(results, 4, "Analytics overview could not be loaded");
	const get = (i: number) => countOf(results[i]?.results?.[0] as { cnt?: number } | undefined);
	return {
		now: Math.floor(Date.now() / 1000),
		today: { newUsers: get(0), newThreads: get(1), newPosts: get(2), checkins: get(3) },
	};
}

async function loadCheckinDailySeries(env: Env, endDate: string, days: number, nowSec: number) {
	const startIso = dayLocalToIso(Math.floor((nowSec + OFFSET) / DAY) - (days - 1));
	const rs = await env.DB.prepare(
		`
		SELECT date_local AS date_local,
		       COUNT(*) AS count
		FROM checkin_history
		WHERE date_local >= ? AND date_local <= ?
		GROUP BY date_local
		ORDER BY date_local ASC
	`,
	)
		.bind(startIso, endDate)
		.all<{ date_local: string; count: number }>();
	return fillDailyByIso(requireAll(rs, "Checkin trend could not be loaded"), days, nowSec);
}

export async function loadAnalyticsTrend(
	env: Env,
	params: { date: string; metric: AnalyticsMetric; range: AnalyticsRange },
) {
	const { date, metric, range } = params;
	const nowSec = shanghaiStart(date);
	const days = rangeDays(range);
	if (metric === "checkins") {
		return {
			metric,
			range,
			series: await loadCheckinDailySeries(env, date, days, nowSec),
		};
	}
	const column = metric === "users" ? "reg_date" : "created_at";
	const table = metric === "users" ? "users" : metric === "threads" ? "threads" : "posts";
	const cutoff = nowSec - (days - 1) * DAY;
	const floor =
		cutoff >= RECENT_TIME_INDEX_FLOOR ? `${column} >= ${RECENT_TIME_INDEX_FLOOR} AND ` : "";
	const rs = await env.DB.prepare(
		`
		SELECT ((${column} + ${OFFSET}) / ${DAY}) AS day_local,
		       COUNT(*) AS count
		FROM ${table}
		WHERE ${floor}${column} >= ?
		GROUP BY day_local
		ORDER BY day_local ASC
	`,
	)
		.bind(cutoff)
		.all<{ day_local: number; count: number }>();
	return {
		metric,
		range,
		series: fillDaily(requireAll(rs, "Trend could not be loaded"), days, nowSec),
	};
}

export async function loadAnalyticsForumDist(
	env: Env,
	params: { date: string; range: AnalyticsRange },
) {
	const { date, range } = params;
	const nowSec = shanghaiStart(date);
	const cutoff = nowSec - (rangeDays(range) - 1) * DAY;
	const recent = cutoff >= RECENT_TIME_INDEX_FLOOR;
	const rs = await env.DB.prepare(
		`
		SELECT p.forum_id  AS forum_id,
		       COALESCE(f.name, '') AS forum_name,
		       COUNT(*)    AS posts
		FROM posts p${recent ? " INDEXED BY idx_posts_created" : ""}
		LEFT JOIN forums f ON f.id = p.forum_id
		WHERE ${recent ? `p.created_at >= ${RECENT_TIME_INDEX_FLOOR} AND ` : ""}p.created_at >= ?
		  AND COALESCE(f.status, -1) >= 0
		GROUP BY p.forum_id
		ORDER BY posts DESC, p.forum_id ASC
		LIMIT ?
	`,
	)
		.bind(cutoff, FORUM_DIST_LIMIT)
		.all<{ forum_id: number; forum_name: string; posts: number }>();
	return {
		range,
		rows: requireAll(rs, "Forum distribution could not be loaded").map((row) => ({
			forumId: row.forum_id,
			forumName: row.forum_name,
			posts: row.posts,
		})),
	};
}

export async function loadAnalyticsCheckinTrend(
	env: Env,
	params: { date: string; range: AnalyticsRange },
) {
	const { date, range } = params;
	const nowSec = shanghaiStart(date);
	return {
		range,
		series: await loadCheckinDailySeries(env, date, rangeDays(range), nowSec),
	};
}

export async function loadLoginsKpi(env: Env, date: string) {
	const dayStart = shanghaiStart(date);
	const row = await env.DB.prepare(
		`SELECT
			COUNT(*) AS total,
			SUM(CASE WHEN ok = 1 THEN 1 ELSE 0 END) AS success,
			SUM(CASE WHEN ok = 0 THEN 1 ELSE 0 END) AS failed,
			COUNT(DISTINCT CASE WHEN ok = 1 AND user_id IS NOT NULL THEN user_id END) AS unique_users,
			COUNT(DISTINCT ip) AS unique_ips,
			SUM(CASE WHEN kind = 'login' THEN 1 ELSE 0 END) AS login_attempts,
			SUM(CASE WHEN kind = 'register' THEN 1 ELSE 0 END) AS register_attempts
		FROM login_history
		WHERE created_at >= ?`,
	)
		.bind(dayStart)
		.first<{
			total: number | null;
			success: number | null;
			failed: number | null;
			unique_users: number | null;
			unique_ips: number | null;
			login_attempts: number | null;
			register_attempts: number | null;
		}>();
	return {
		now: Math.floor(Date.now() / 1000),
		dayStart,
		totalAttempts: Number(row?.total ?? 0),
		successAttempts: Number(row?.success ?? 0),
		failedAttempts: Number(row?.failed ?? 0),
		uniqueUsers: Number(row?.unique_users ?? 0),
		uniqueIps: Number(row?.unique_ips ?? 0),
		loginAttempts: Number(row?.login_attempts ?? 0),
		registerAttempts: Number(row?.register_attempts ?? 0),
	};
}

export interface LoginsListParams {
	date: string;
	ok: number | null;
	kind: string | null;
	errorCode: string | null;
	page: number;
	limit: number;
}

export async function loadLoginsList(env: Env, params: LoginsListParams) {
	const { conditions, binds } = buildFilters([
		["created_at >= ?", shanghaiStart(params.date)],
		["ok = ?", params.ok],
		["kind = ?", params.kind],
		["error_code = ?", params.errorCode],
	]);
	const where = conditions.join(" AND ");
	const { page, limit } = params;
	const [countRow, listResult] = await Promise.all([
		env.DB.prepare(`SELECT COUNT(*) AS total FROM login_history WHERE ${where}`)
			.bind(...binds)
			.first<{ total: number }>(),
		env.DB.prepare(
			`SELECT id, user_id, username, ok, kind, error_code, ip, user_agent, bot_class, created_at
			 FROM login_history
			 WHERE ${where}
			 ORDER BY created_at DESC
			 LIMIT ? OFFSET ?`,
		)
			.bind(...binds, limit, (page - 1) * limit)
			.all<{
				id: number;
				user_id: number | null;
				username: string;
				ok: 0 | 1;
				kind: string;
				error_code: string;
				ip: string;
				user_agent: string;
				bot_class: string;
				created_at: number;
			}>(),
	]);
	return {
		page,
		limit,
		total: countOf(countRow),
		rows: requireAll(listResult, "Login list could not be loaded").map((row) => ({
			id: row.id,
			userId: row.user_id,
			username: row.username,
			ok: row.ok,
			kind: row.kind,
			errorCode: row.error_code,
			ip: maskIp(row.ip),
			userAgent: row.user_agent,
			botClass: row.bot_class,
			createdAt: row.created_at,
		})),
	};
}

export async function loadUserCheckins(
	env: Env,
	params: { userId: number; from: string; to: string },
) {
	const { userId, from, to } = params;
	const [user, aggregate, history] = await Promise.all([
		env.DB.prepare("SELECT id, username, status FROM users WHERE id = ?")
			.bind(userId)
			.first<{ id: number; username: string; status: number }>(),
		env.DB.prepare("SELECT * FROM user_checkins WHERE user_id = ?").bind(userId).first<{
			user_id: number;
			total_days: number;
			month_days: number;
			streak_days: number;
			reward_total: number;
			last_reward: number;
			mood: string;
			message: string;
			last_checkin_at: number;
		}>(),
		env.DB.prepare(
			`SELECT user_id, date_local, mood, message, reward, created_at
			 FROM checkin_history
			 WHERE user_id = ? AND date_local >= ? AND date_local <= ?
			 ORDER BY date_local DESC
			 LIMIT ?`,
		)
			.bind(userId, from, to, MAX_HISTORY_ROWS)
			.all<{
				user_id: number;
				date_local: string;
				mood: string;
				message: string;
				reward: number;
				created_at: number;
			}>(),
	]);
	if (!user || user.status === -99) return null;
	const historyRows = requireAll(history, "Checkin history could not be loaded");
	const mapped: CheckinHistoryEntry[] = historyRows.map((row) => ({
		userId: row.user_id,
		dateLocal: row.date_local,
		mood: row.mood,
		message: row.message,
		reward: row.reward,
		createdAt: row.created_at,
	}));
	return {
		userId,
		username: user.username,
		checkin: aggregate ? toUserCheckin(aggregate) : null,
		history: mapped,
		range: { from, to },
		truncated: mapped.length === MAX_HISTORY_ROWS,
	};
}

export async function loadStatsTotals(env: Env) {
	const keys = ["stats.total_members", "stats.total_threads", "stats.total_posts"];
	const result = await env.DB.prepare("SELECT key, value FROM settings WHERE key IN (?, ?, ?)")
		.bind(...keys)
		.all<{ key: string; value: string }>();
	const rows = requireAll(result, "Stored statistics could not be loaded");
	const values = new Map(rows.map((row) => [row.key, row.value]));
	const count = (key: string): number | null => {
		const value = values.get(key);
		if (value === undefined) return null;
		const number = Number(value);
		if (!/^\d+$/.test(value) || !Number.isSafeInteger(number))
			throw new Error("Invalid stored statistics counter");
		return number;
	};
	return {
		users: { total: count(keys[0]) },
		threads: { total: count(keys[1]) },
		posts: { total: count(keys[2]) },
		source: "stored-counters" as const,
		observedAt: Date.now(),
	};
}

export interface AdminLogsListParams {
	adminId: number | null;
	action: string | null;
	targetType: string | null;
	targetId: number | null;
	startDate: number | null;
	endDate: number | null;
	page: number;
	limit: number;
}

export async function loadAdminLogsList(env: Env, params: AdminLogsListParams) {
	const { conditions, binds } = buildFilters([
		["admin_id = ?", params.adminId],
		["action = ?", params.action],
		["target_type = ?", params.targetType],
		["target_id = ?", params.targetId],
		["created_at >= ?", params.startDate],
		["created_at <= ?", params.endDate],
	]);
	const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
	const { page, limit } = params;
	const [countRow, result] = await Promise.all([
		env.DB.prepare(`SELECT COUNT(*) as total FROM admin_logs ${where}`)
			.bind(...binds)
			.first<{ total: number }>(),
		env.DB.prepare(
			`SELECT ${ADMIN_LOG_COLUMNS} FROM admin_logs ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
		)
			.bind(...binds, limit, (page - 1) * limit)
			.all(),
	]);
	return {
		items: requireAll(result, "Admin logs could not be loaded").map((row) =>
			toAdminLog(row as Record<string, unknown>),
		),
		total: countOf(countRow),
		page,
		limit,
	};
}
