import { UserRole } from "@ellie/types";
import type { Env } from "../lib/env";
import { isTokenExpired, verifyJwt } from "../lib/jwt";
import { getSettingsFresh, type SettingsMap } from "../lib/settings";

import { errorResponse } from "./error";

const MAINTENANCE_TTL_MS = 5 * 60 * 1000;
const maintenanceSettings = new WeakMap<KVNamespace, { expiresAt: number; value: SettingsMap }>();

async function getMaintenanceSettings(env: Env): Promise<SettingsMap> {
	const cached = maintenanceSettings.get(env.KV);
	if (cached && cached.expiresAt > Date.now()) return cached.value;
	const value = await getSettingsFresh(env, [
		"features.access.maintenance_mode",
		"features.access.maintenance_admin_bypass",
		"features.access.maintenance_message",
	]);
	maintenanceSettings.set(env.KV, { expiresAt: Date.now() + MAINTENANCE_TTL_MS, value });
	return value;
}

const BYPASS_PREFIXES = [
	"/api/live",
	"/api/admin/",
	"/api/v1/auth/login",
	"/api/v1/auth/logout",
	"/api/v1/auth/refresh",
	"/api/v1/auth/me",
	"/api/v1/settings",
];

export async function checkMaintenance(
	request: Request,
	env: Env,
	origin?: string,
): Promise<Response | null> {
	const url = new URL(request.url);
	const path = url.pathname;

	if (BYPASS_PREFIXES.some((prefix) => path.startsWith(prefix))) {
		return null;
	}

	const current = await getMaintenanceSettings(env);
	const isMaintenanceMode = current["features.access.maintenance_mode"] === true;
	if (!isMaintenanceMode) {
		return null;
	}

	const adminBypass = current["features.access.maintenance_admin_bypass"] === true;
	if (adminBypass) {
		const isForumAdmin = await checkForumAdmin(request, env);
		if (isForumAdmin) {
			return null;
		}
	}

	const message = current["features.access.maintenance_message"] ?? "系统维护中，请稍后再试...";

	return errorResponse("MAINTENANCE_MODE", 503, { message }, origin);
}

/**
 * Check if request has a valid JWT with admin role, verified against DB.
 * Verifies both JWT validity AND current DB role/status to prevent
 * demoted or banned admins from bypassing maintenance.
 */
async function checkForumAdmin(request: Request, env: Env): Promise<boolean> {
	const authHeader = request.headers.get("Authorization");
	if (!authHeader?.startsWith("Bearer ")) {
		return false;
	}

	try {
		const token = authHeader.slice(7);
		const payload = (await verifyJwt(token, env.JWT_SECRET)) as {
			userId: number;
			role: number;
			exp: number;
		};

		if (isTokenExpired(payload)) {
			return false;
		}

		if (payload.role !== UserRole.Admin) {
			return false;
		}

		const user = await env.DB.prepare("SELECT role, status FROM users WHERE id = ?")
			.bind(payload.userId)
			.first<{ role: number; status: number }>();

		if (!user) {
			return false;
		}

		return user.role === UserRole.Admin && user.status >= 0;
	} catch {
		return false;
	}
}
