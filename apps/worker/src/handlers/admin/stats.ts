import { loadStatsTotals } from "../../lib/admin-reports";
import type { Env } from "../../lib/env";
import { jsonNoStoreResponse } from "../../lib/response";

async function getStats(request: Request, env: Env): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	return jsonNoStoreResponse(await loadStatsTotals(env), origin);
}

export const handleStats = getStats;
