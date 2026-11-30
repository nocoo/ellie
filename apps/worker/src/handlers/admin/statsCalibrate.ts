import { withEntityAuth } from "../../lib/adminHelpers";
import { invalidateStatisticsReports } from "../../lib/cache/invalidate";
import { loadPublicStats } from "../../lib/cache/public-stats-read";
import type { EntityConfig } from "../../lib/crud";
import { confirmedBatch } from "../../lib/d1-write";
import type { Env } from "../../lib/env";
import { jsonNoStoreResponse } from "../../lib/response";
import { shanghaiDateLocal } from "../../lib/shanghaiTime";
import { errorResponse } from "../../middleware/error";

// Admin stats calibration handler — GET/POST /api/admin/stats/calibrate
// Allows admin to view stored counter values, run COUNT(*) + persistent offset
// queries, and apply offsets or calibrated real values to the stored counters.

// ─── Types ───────────────────────────────────────────────────

interface CounterRow {
	key: string;
	stored: number;
	offset: number;
	real: number | null; // null until "Run Statistics" is clicked
}

interface CalibrateGetResponse {
	counters: CounterRow[];
	todayPosts: number;
	todayDate: string;
}

interface CalibratePostResponse {
	success: boolean;
	counters?: CounterRow[];
}

// ─── Entity config ───────────────────────────────────────────

const calibrateConfig: EntityConfig = {
	table: "",
	entityName: "STATS_CALIBRATE",
	auth: "admin",
	columns: "",
	mapper: (row) => row,
};

// ─── Counter keys ────────────────────────────────────────────

const COUNTER_KEYS = [
	"stats.total_threads",
	"stats.total_posts",
	"stats.total_members",
	"stats.yesterday_posts",
] as const;

type CounterKey = (typeof COUNTER_KEYS)[number];

const OFFSET_KEYS: Partial<Record<CounterKey, string>> = {
	"stats.total_threads": "stats.offset.total_threads",
	"stats.total_posts": "stats.offset.total_posts",
	"stats.total_members": "stats.offset.total_members",
};

const ALL_SETTING_KEYS = [...COUNTER_KEYS, ...(Object.values(OFFSET_KEYS) as string[])];

// ─── Action handlers ─────────────────────────────────────────

async function loadCounterSettings(env: Env): Promise<{
	stored: Map<string, number>;
	offsets: Map<string, number>;
}> {
	const settingsResult = await env.DB.prepare(
		`SELECT key, value FROM settings WHERE key IN (${ALL_SETTING_KEYS.map(() => "?").join(", ")})`,
	)
		.bind(...ALL_SETTING_KEYS)
		.all<{ key: string; value: string }>();
	if (!settingsResult.success) throw new Error("Statistics counters could not be loaded");

	const raw = new Map<string, number>();
	for (const row of settingsResult.results) {
		raw.set(row.key, Number.parseInt(row.value, 10) || 0);
	}

	const stored = new Map<string, number>();
	const offsets = new Map<string, number>();
	for (const key of COUNTER_KEYS) {
		stored.set(key, raw.get(key) ?? 0);
		const offsetKey = OFFSET_KEYS[key];
		offsets.set(key, offsetKey ? (raw.get(offsetKey) ?? 0) : 0);
	}
	return { stored, offsets };
}

async function loadRealCounts(
	env: Env,
	offsets: Map<string, number>,
): Promise<Map<string, number>> {
	const tables = [
		["stats.total_threads", "threads"],
		["stats.total_posts", "posts"],
		["stats.total_members", "users"],
	] as const;
	return new Map(
		await Promise.all(
			tables.map(async ([key, table]) => {
				const row = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).first<{
					cnt: number;
				}>();
				if (!row || !Number.isSafeInteger(row.cnt) || row.cnt < 0) {
					throw new Error("Statistics count could not be loaded");
				}
				return [key, row.cnt + (offsets.get(key) ?? 0)] as const;
			}),
		),
	);
}

async function writeCounters(env: Env, statements: D1PreparedStatement[]): Promise<void> {
	const written = await confirmedBatch(env, statements);
	if (written.some((row) => row.meta?.changes !== 1)) {
		throw new Error("Statistics writes were not confirmed");
	}
	await invalidateStatisticsReports(env);
}

async function handleRunStats(env: Env, origin?: string): Promise<Response> {
	const { stored, offsets } = await loadCounterSettings(env);
	const real = await loadRealCounts(env, offsets);

	const counters: CounterRow[] = COUNTER_KEYS.map((key) => ({
		key,
		stored: stored.get(key) ?? 0,
		offset: offsets.get(key) ?? 0,
		real: real.get(key) ?? null,
	}));

	return jsonNoStoreResponse({ success: true, counters } satisfies CalibratePostResponse, origin);
}

async function handleApplyReal(env: Env, origin?: string): Promise<Response> {
	const { offsets } = await loadCounterSettings(env);
	const real = await loadRealCounts(env, offsets);
	const now = Math.floor(Date.now() / 1000);
	await writeCounters(
		env,
		[...real].map(([key, count]) =>
			env.DB.prepare(
				`INSERT INTO settings (key, value, type, updated_at) VALUES (?, ?, 'number', ?)
		 ON CONFLICT(key) DO UPDATE SET value = excluded.value, type = excluded.type, updated_at = excluded.updated_at`,
			).bind(key, String(count), now),
		),
	);

	return jsonNoStoreResponse({ success: true } satisfies CalibratePostResponse, origin);
}

async function handleApplyOffsets(env: Env, offsets: unknown, origin?: string): Promise<Response> {
	if (!offsets || typeof offsets !== "object" || Array.isArray(offsets)) {
		return errorResponse("INVALID_BODY", 400, { message: "offsets required" }, origin);
	}

	const now = Math.floor(Date.now() / 1000);
	const updates: D1PreparedStatement[] = [];

	for (const [key, offset] of Object.entries(offsets)) {
		if (
			!COUNTER_KEYS.includes(key as CounterKey) ||
			typeof offset !== "number" ||
			!Number.isSafeInteger(offset)
		) {
			return errorResponse(
				"INVALID_BODY",
				400,
				{ message: "Unknown counter or invalid integer offset", key },
				origin,
			);
		}
		if (offset === 0) continue;

		const upsertDelta = `INSERT INTO settings (key, value, type, updated_at) VALUES (?, ?, 'number', ?)
				 ON CONFLICT(key) DO UPDATE SET value = CAST(settings.value AS INTEGER) + CAST(excluded.value AS INTEGER), type = excluded.type, updated_at = excluded.updated_at`;
		updates.push(env.DB.prepare(upsertDelta).bind(key, String(offset), now));

		const offsetKey = OFFSET_KEYS[key as CounterKey];
		if (offsetKey) {
			updates.push(env.DB.prepare(upsertDelta).bind(offsetKey, String(offset), now));
		}
	}

	if (updates.length > 0) {
		await writeCounters(env, updates);
	}

	return jsonNoStoreResponse({ success: true } satisfies CalibratePostResponse, origin);
}

// ─── Main handlers ───────────────────────────────────────────

async function handleGet(request: Request, env: Env): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const { stored, offsets } = await loadCounterSettings(env);

	const counters: CounterRow[] = COUNTER_KEYS.map((key) => ({
		key,
		stored: stored.get(key) ?? 0,
		offset: offsets.get(key) ?? 0,
		real: null,
	}));

	const snapshot = await loadPublicStats(env);

	const response: CalibrateGetResponse = {
		counters,
		todayPosts: snapshot.todayPosts,
		todayDate: shanghaiDateLocal(),
	};

	return jsonNoStoreResponse(response, origin);
}

async function handlePost(request: Request, env: Env): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return errorResponse("INVALID_BODY", 400, undefined, origin);
	}

	if (!body || typeof body !== "object" || Array.isArray(body)) {
		return errorResponse("INVALID_BODY", 400, undefined, origin);
	}
	const input = body as Record<string, unknown>;
	switch (input.action) {
		case "run_stats":
			return handleRunStats(env, origin);
		case "apply_real":
			return handleApplyReal(env, origin);
		case "apply_offsets":
			return handleApplyOffsets(env, input.offsets, origin);
		default:
			return errorResponse("INVALID_BODY", 400, { message: "Unknown action" }, origin);
	}
}

// ─── Exports ─────────────────────────────────────────────────

export const handleCalibrateGet = withEntityAuth(calibrateConfig, handleGet);
export const handleCalibratePost = withEntityAuth(calibrateConfig, handlePost);
