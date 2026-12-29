import { VERSION } from "@ellie/types";
import type { Env } from "../lib/env";
import { corsHeaders } from "../middleware/cors";

const bootedAt = Date.now();
export const LIVE_TIMEOUT_MS = 2_000;

async function withDeadline<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			promise,
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => reject(new Error("live check timeout")), timeoutMs);
			}),
		]);
	} finally {
		if (timer !== undefined) clearTimeout(timer);
	}
}

export async function live(
	request: Request,
	env: Env,
	timeoutMs: number = LIVE_TIMEOUT_MS,
): Promise<Response> {
	const origin = request.headers.get("Origin") ?? undefined;
	const timestamp = new Date().toISOString();
	const uptime = Math.round((Date.now() - bootedAt) / 1000);
	let healthy = false;

	if (!env.DB) {
		console.error("live_check_missing_binding", "DB");
	} else {
		try {
			const row = await withDeadline(
				env.DB.prepare("SELECT 1 AS ok").first<{ ok?: number }>(),
				timeoutMs,
			);
			if (row?.ok !== 1) {
				throw new Error("unexpected probe row");
			}
			healthy = true;
		} catch (err) {
			console.error("live_check_db_failed", err instanceof Error ? err.message : String(err));
		}
	}

	const body = {
		status: healthy ? "ok" : "down",
		version: VERSION,
		component: "ellie-worker",
		checks: { db: healthy ? "ok" : "error" },
		timestamp,
		uptime,
		database: { connected: healthy },
		...(env.ENVIRONMENT === "test" ? { environment: "test" } : {}),
	};

	return new Response(JSON.stringify(body), {
		status: healthy ? 200 : 503,
		headers: {
			...corsHeaders(origin),
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "no-store",
			"X-Content-Type-Options": "nosniff",
			"X-Robots-Tag": "noindex",
		},
	});
}
