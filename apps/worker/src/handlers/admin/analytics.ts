// Admin analytics handlers — query-only dashboard endpoints (P2).

import {
	ALLOWED_METRICS,
	ALLOWED_RANGES,
	type AnalyticsMetric,
	type AnalyticsRange,
	dayLocalToIso,
	FORUM_DIST_LIMIT,
	fillDaily,
	fillDailyByIso,
	loadAnalyticsCheckinTrend,
	loadAnalyticsForumDist,
	loadAnalyticsOverview,
	loadAnalyticsTrend,
	localTodayIso,
	localTodayStart,
	shanghaiDateLocal,
} from "../../lib/admin-reports";
import type { Env } from "../../lib/env";
import { jsonNoStoreResponse } from "../../lib/response";
import { errorResponse } from "../../middleware/error";

function parseRange(url: URL): AnalyticsRange | null {
	const raw = url.searchParams.get("range") ?? "7d";
	return (ALLOWED_RANGES as readonly string[]).includes(raw) ? (raw as AnalyticsRange) : null;
}
function parseMetric(url: URL): AnalyticsMetric | null {
	const raw = url.searchParams.get("metric") ?? "users";
	return (ALLOWED_METRICS as readonly string[]).includes(raw) ? (raw as AnalyticsMetric) : null;
}

async function overviewHandler(request: Request, env: Env): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const date = shanghaiDateLocal(Math.floor(Date.now() / 1000));
	return jsonNoStoreResponse(await loadAnalyticsOverview(env, date), origin);
}

async function trendHandler(request: Request, env: Env): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const url = new URL(request.url);
	const metric = parseMetric(url);
	const range = parseRange(url);
	if (!metric)
		return errorResponse("INVALID_METRIC", 400, { allowed: [...ALLOWED_METRICS] }, origin);
	if (!range) return errorResponse("INVALID_RANGE", 400, { allowed: [...ALLOWED_RANGES] }, origin);
	return jsonNoStoreResponse(
		await loadAnalyticsTrend(env, {
			date: shanghaiDateLocal(Math.floor(Date.now() / 1000)),
			metric,
			range,
		}),
		origin,
	);
}

async function forumDistHandler(request: Request, env: Env): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const range = parseRange(new URL(request.url));
	if (!range) return errorResponse("INVALID_RANGE", 400, { allowed: [...ALLOWED_RANGES] }, origin);
	return jsonNoStoreResponse(
		await loadAnalyticsForumDist(env, {
			date: shanghaiDateLocal(Math.floor(Date.now() / 1000)),
			range,
		}),
		origin,
	);
}

async function checkinHandler(request: Request, env: Env): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const range = parseRange(new URL(request.url));
	if (!range) return errorResponse("INVALID_RANGE", 400, { allowed: [...ALLOWED_RANGES] }, origin);
	return jsonNoStoreResponse(
		await loadAnalyticsCheckinTrend(env, {
			date: shanghaiDateLocal(Math.floor(Date.now() / 1000)),
			range,
		}),
		origin,
	);
}

export const getOverview = overviewHandler;
export const getTrend = trendHandler;
export const getForumDist = forumDistHandler;
export const getCheckinTrend = checkinHandler;

export const _internal = {
	localTodayStart,
	localTodayIso,
	dayLocalToIso,
	fillDaily,
	fillDailyByIso,
	ALLOWED_METRICS,
	ALLOWED_RANGES,
	FORUM_DIST_LIMIT,
};
