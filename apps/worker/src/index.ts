import { cleanupLoginHistory } from "./lib/analytics/loginHistory";
import { CacheLoadLimitError } from "./lib/cache/wrap";
import { cleanupCapState } from "./lib/cap";
import { refreshDailyStatistics } from "./lib/daily-statistics";
import { cleanupEmailVerificationState } from "./lib/email-verify";
import type { CFRequest, Env } from "./lib/env";
import { cleanupRefreshTokens } from "./lib/refresh-token";
import { cleanupOrphanUploads } from "./lib/upload-objects";
import { validateApiKey } from "./middleware/apiKey";
import { configureAllowedOrigins, corsHeaders } from "./middleware/cors";
import { errorResponse } from "./middleware/error";
import { checkMaintenance } from "./middleware/maintenance";
import { matchApiRoute, matchInternalRoute } from "./routes";

export type { CFRequest, Env };

export default {
	async fetch(request: CFRequest, bindings: Env, ctx: ExecutionContext): Promise<Response> {
		const url = new URL(request.url);
		const path = url.pathname;
		if (
			bindings.DEPLOYMENT_FREEZE === "true" &&
			!(
				request.method === "GET" &&
				(path === "/api/live" || path === "/api/internal/statistics/snapshot")
			)
		) {
			return new Response(JSON.stringify({ error: { code: "DEPLOYMENT_FROZEN" } }), {
				status: 503,
				headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
			});
		}

		const origin = request.headers.get("Origin") ?? undefined;
		const env = bindings;
		configureAllowedOrigins(env.ALLOWED_ORIGINS);

		if (request.method === "OPTIONS" && !path.startsWith("/api/internal/statistics/")) {
			return new Response(null, { status: 204, headers: corsHeaders(origin) });
		}

		try {
			const internal = matchInternalRoute(path, request.method);
			if (internal) {
				return await internal({ request, env, ctx, origin });
			}

			const apiKeyError = validateApiKey(request, env, origin);
			if (apiKeyError) return apiKeyError;

			const maintenanceError = await checkMaintenance(request, env, origin);
			if (maintenanceError) return maintenanceError;

			const matched = matchApiRoute(path, request.method);
			if (matched) {
				return await matched.handle({
					request,
					env,
					ctx,
					origin,
					match: matched.match,
				});
			}

			return errorResponse("NOT_FOUND", 404, { path }, origin);
		} catch (err) {
			if (err instanceof CacheLoadLimitError) {
				return errorResponse("SERVICE_UNAVAILABLE", 503, { message: err.message }, origin);
			}
			return errorResponse(
				"INTERNAL_ERROR",
				500,
				{ message: err instanceof Error ? err.message : String(err) },
				origin,
			);
		}
	},

	async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
		if (env.DEPLOYMENT_FREEZE === "true") return;
		if (event.cron !== "0 19 * * *") {
			console.warn("[cron] unknown schedule fired", { cron: event.cron });
			return;
		}
		ctx.waitUntil(
			refreshDailyStatistics(env).catch((err) => {
				console.warn("[cron] refreshDailyStatistics failed", err);
			}),
		);
		ctx.waitUntil(
			cleanupLoginHistory(env).catch((err) => {
				console.warn("[cron] cleanupLoginHistory failed", err);
			}),
		);
		ctx.waitUntil(
			cleanupCapState(env).catch((err) => {
				console.warn("[cron] cleanupCapState failed", err);
			}),
		);
		ctx.waitUntil(
			cleanupRefreshTokens(env).catch((err) => {
				console.warn("[cron] cleanupRefreshTokens failed", err);
			}),
		);
		ctx.waitUntil(
			cleanupEmailVerificationState(env).catch((err) => {
				console.warn("[cron] cleanupEmailVerificationState failed", err);
			}),
		);
		ctx.waitUntil(
			cleanupOrphanUploads(env).catch((err) => {
				console.warn("[cron] cleanupOrphanUploads failed", err);
			}),
		);
	},
};
