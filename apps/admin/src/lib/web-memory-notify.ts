/**
 * Best-effort stateless Web memory display invalidation for Admin-originated writes.
 *
 * After a successful relevant business mutation (see `admin-api.ts`), Admin asks
 * the configured Web process to clear its display memory families via a single
 * stateless `POST { action: "clear" }` on the authenticated internal channel.
 *
 * Contract:
 *   - Best effort only: every failure is swallowed with a console.warn; a
 *     committed Worker write is never turned into an error.
 *   - Reuses WEB_MEMORY_ADMIN_URL + MEMORY_CACHE_ADMIN_KEY — no new secrets.
 */

import "server-only";

import { MEMORY_CACHE_ADMIN_HEADER, MEMORY_CACHE_WEB_PATH } from "@ellie/types";

const REQUEST_TIMEOUT_MS = 2_000;

interface WebMemoryConfig {
	origin: string;
	key: string;
}

function resolveConfig(): WebMemoryConfig | null {
	const base = process.env.WEB_MEMORY_ADMIN_URL?.trim();
	const key = process.env.MEMORY_CACHE_ADMIN_KEY;
	if (!base || !key) return null;
	try {
		const url = new URL(base);
		if (
			(url.protocol !== "https:" && url.protocol !== "http:") ||
			url.username ||
			url.password ||
			url.pathname !== "/" ||
			url.search ||
			url.hash
		) {
			return null;
		}
		return { origin: url.origin, key };
	} catch {
		return null;
	}
}

export async function notifyWebDisplayInvalidation(): Promise<void> {
	const config = resolveConfig();
	if (!config) return;
	try {
		const res = await fetch(new URL(MEMORY_CACHE_WEB_PATH, config.origin), {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				[MEMORY_CACHE_ADMIN_HEADER]: config.key,
			},
			body: JSON.stringify({ action: "clear" }),
			cache: "no-store",
			redirect: "error",
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		if (!res.ok) throw new Error(`clear responded ${res.status}`);
		await res.body?.cancel().catch(() => undefined);
	} catch (error) {
		console.warn(
			"[web-memory-notify] best-effort memory clear failed; falling back to TTL convergence",
			error,
		);
	}
}
