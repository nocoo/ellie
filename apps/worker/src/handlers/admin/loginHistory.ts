// Admin login-history endpoints (P4). Raw IP reveal is intentionally absent here.

import {
	LIST_PAGE_SIZE_DEFAULT,
	LIST_PAGE_SIZE_MAX,
	loadLoginsKpi,
	loadLoginsList,
	localTodayStart,
	maskIp,
	shanghaiDateLocal,
} from "../../lib/admin-reports";
import type { Env } from "../../lib/env";
import { jsonNoStoreResponse } from "../../lib/response";

function listFilters(url: URL) {
	const okFilter = url.searchParams.get("ok");
	const kindFilter = url.searchParams.get("kind");
	const errorCodeFilter = url.searchParams.get("errorCode");
	const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
	const rawLimit = Number.parseInt(
		url.searchParams.get("limit") ?? String(LIST_PAGE_SIZE_DEFAULT),
		10,
	);
	const limit = Math.min(
		LIST_PAGE_SIZE_MAX,
		Math.max(1, Number.isFinite(rawLimit) ? rawLimit : LIST_PAGE_SIZE_DEFAULT),
	);
	return {
		ok: okFilter === "0" || okFilter === "1" ? Number.parseInt(okFilter, 10) : null,
		kind: kindFilter === "login" || kindFilter === "register" ? kindFilter : null,
		errorCode:
			errorCodeFilter && errorCodeFilter.length > 0 && errorCodeFilter.length <= 64
				? errorCodeFilter
				: null,
		page,
		limit,
	};
}

async function kpiHandler(request: Request, env: Env): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const date = shanghaiDateLocal(Math.floor(Date.now() / 1000));
	return jsonNoStoreResponse(await loadLoginsKpi(env, date), origin);
}

async function listHandler(request: Request, env: Env): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const filters = listFilters(new URL(request.url));
	const date = shanghaiDateLocal(Math.floor(Date.now() / 1000));
	return jsonNoStoreResponse(await loadLoginsList(env, { date, ...filters }), origin);
}

export const getTodayLoginsKpi = kpiHandler;
export const getTodayLoginsList = listHandler;

export const _internal = {
	localTodayStart,
	maskIp,
	LIST_PAGE_SIZE_MAX,
	LIST_PAGE_SIZE_DEFAULT,
};
