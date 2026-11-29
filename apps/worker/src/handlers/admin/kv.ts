// Admin KV cache controls — overview snapshot, refresh/invalidation, and key delete.
// All endpoints are gated by Key B at the router level (`apiKey` middleware).

import { withEntityAuth } from "../../lib/adminHelpers";
import { resolveActor, writeAdminLog } from "../../lib/adminLog";
import { captureMonitorSnapshot, readMonitorSnapshot } from "../../lib/cache/admin-monitor-read";
import {
	bumpDigestGen,
	bumpForumTreeGen,
	bumpPostListGen,
	bumpThreadListGen,
	bumpThreadListGenAll,
	bumpThreadMetaGen,
} from "../../lib/cache/invalidate";
import { findFamily, type KvFamilySpec, resolveFamilyForKey } from "../../lib/cache/kv-registry";
import { CacheManagementError, deleteCacheEntry } from "../../lib/cache/manage";
import type { EntityConfig } from "../../lib/crud";
import type { Env } from "../../lib/env";
import { jsonNoStoreResponse } from "../../lib/response";
import { invalidateUserCache } from "../../lib/user-cache";
import { errorResponse } from "../../middleware/error";

const kvConfig: EntityConfig = {
	table: "forums",
	entityName: "KV_MONITOR",
	auth: "admin",
	columns: "id",
	mapper: (row) => row,
	notFoundCode: "KV_FAMILY_NOT_FOUND",
};

const UNAVAILABLE_GEN = "!unavailable";

async function shortHash(input: string): Promise<string> {
	const data = new TextEncoder().encode(input);
	const buf = await crypto.subtle.digest("SHA-256", data);
	const bytes = new Uint8Array(buf);
	let out = "";
	for (let i = 0; i < 3; i++) {
		out += bytes[i].toString(16).padStart(2, "0");
	}
	return out;
}

function maskIpSuffix(suffix: string): string {
	if (suffix.includes(".")) {
		const parts = suffix.split(".");
		if (parts.length === 4) return `${parts[0]}.${parts[1]}.*.*`;
	}
	if (suffix.includes(":")) {
		const parts = suffix.split(":");
		if (parts.length >= 4) return `${parts.slice(0, 4).join(":")}::*`;
	}
	return "***";
}

async function maskKeyName(key: string, family: KvFamilySpec): Promise<string> {
	if (family.nameSensitivity === "public") return key;
	if (family.nameSensitivity === "hide") return "[hidden]";
	const suffix = key.slice(family.listPrefix.length);
	if (suffix.length === 0) return key;
	switch (family.family) {
		case "login-ip":
		case "login-lockout-ip":
		case "reg-ip":
		case "chk-usr-ip":
			return `${family.listPrefix}${maskIpSuffix(suffix)}`;
		case "email_verify":
		case "email_verify_lock":
			return `${family.listPrefix}u_${await shortHash(suffix)}`;
		default:
			return `${family.listPrefix}***`;
	}
}

function isUnavailableGen(value: string): boolean {
	return value === UNAVAILABLE_GEN || value.includes(UNAVAILABLE_GEN);
}

function isRuntimeFamily(spec: KvFamilySpec): boolean {
	return (
		spec.category === "session" ||
		spec.category === "rate-limit" ||
		spec.category === "throttle" ||
		spec.category === "gen" ||
		spec.category === "sticky-stats" ||
		spec.category === "snapshot"
	);
}

function canDeleteFamilyEntry(spec: KvFamilySpec): {
	allowed: boolean;
	restriction: string | null;
} {
	const runtime = isRuntimeFamily(spec);
	const hide = spec.nameSensitivity === "hide";
	const allowed = !!spec.tier && spec.valueSensitivity !== "no-read" && !hide;
	const restriction = runtime
		? "runtime-state"
		: hide
			? "name-hidden"
			: spec.valueSensitivity === "no-read"
				? "value-forbidden"
				: null;
	return { allowed, restriction };
}

async function parseBody(request: Request): Promise<Record<string, unknown> | null> {
	try {
		const text = await request.text();
		if (!text) return {};
		return JSON.parse(text) as Record<string, unknown>;
	} catch {
		return null;
	}
}

export const overview = withEntityAuth(
	kvConfig,
	async (request: Request, env: Env): Promise<Response> => {
		const origin = request.headers.get("Origin") ?? undefined;
		const data = await readMonitorSnapshot(env);
		return jsonNoStoreResponse(
			data ?? { families: [], observedAt: null, source: "registry+kv-list-metadata" },
			origin,
		);
	},
);

export const snapshot = withEntityAuth(
	kvConfig,
	async (request: Request, env: Env): Promise<Response> => {
		return jsonNoStoreResponse(
			await captureMonitorSnapshot(env),
			request.headers.get("Origin") ?? undefined,
		);
	},
);

const SIMPLE_BUMP_ACTIONS: Record<string, { gen: string; run: (env: Env) => Promise<string> }> = {
	"bump-forum-tree": { gen: "forum:tree:gen", run: bumpForumTreeGen },
	"bump-thread-list-all": { gen: "thread:list:gen:all", run: bumpThreadListGenAll },
	"bump-digest": { gen: "digest:gen", run: bumpDigestGen },
};

export const refresh = withEntityAuth(
	kvConfig,
	async (request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> => {
		const origin = request.headers.get("Origin") ?? undefined;
		const body = await parseBody(request);
		if (!body) return errorResponse("INVALID_BODY", 400, undefined, origin);
		const familyParam = typeof body.family === "string" ? body.family : null;
		if (!familyParam) return errorResponse("MISSING_FAMILY", 400, undefined, origin);
		const spec = findFamily(familyParam);
		if (!spec) return errorResponse("KV_FAMILY_NOT_FOUND", 404, undefined, origin);
		const action = body.action as { kind?: string } | undefined;
		const kind = action?.kind;
		if (!kind || kind !== spec.refresh.kind) {
			return errorResponse(
				"KV_ACTION_MISMATCH",
				400,
				{ family: spec.family, expected: spec.refresh.kind, got: kind ?? null },
				origin,
			);
		}
		const actor = resolveActor(request, env);

		const simpleBump = SIMPLE_BUMP_ACTIONS[spec.refresh.kind];
		if (simpleBump) {
			return finishGroupBump(
				env,
				actor,
				spec,
				simpleBump.gen,
				await simpleBump.run(env),
				origin,
				ctx,
			);
		}

		switch (spec.refresh.kind) {
			case "bump-thread-list-forum":
				return refreshBumpThreadListForum(env, actor, spec, action, origin, ctx);
			case "bump-thread-meta":
			case "bump-post-list":
				return refreshBumpThreadScoped(env, actor, spec, action, origin, ctx);
			case "delete-literal":
				return refreshDeleteLiteral(env, actor, spec, action, origin, ctx);
			case "delete-user-mini":
				return refreshDeleteUserMini(env, actor, spec, action, origin, ctx);
			case "none":
				return errorResponse("KV_ACTION_NOT_ALLOWED", 400, { family: spec.family }, origin);
		}
		return errorResponse("KV_ACTION_NOT_ALLOWED", 400, { family: spec.family }, origin);
	},
);

async function finishGroupBump(
	env: Env,
	actor: Awaited<ReturnType<typeof resolveActor>>,
	spec: { family: string },
	gen: string,
	newGen: string,
	origin: string | undefined,
	_ctx: ExecutionContext | undefined,
	extra: Record<string, unknown> = {},
): Promise<Response> {
	const targetId =
		typeof extra.forumId === "number"
			? extra.forumId
			: typeof extra.threadId === "number"
				? extra.threadId
				: null;
	if (isUnavailableGen(newGen)) {
		await writeAdminLog(env, actor, {
			action: "kv.bump_gen",
			targetType: "kv_family",
			targetId,
			details: { family: spec.family, gen, newGen, outcome: "failed" },
		});
		return jsonNoStoreResponse(
			{
				ok: false,
				family: spec.family,
				...extra,
				newGen,
				outcome: "failed",
				rebuilt: false,
				observedAt: Date.now(),
				error: {
					code: "KV_INVALIDATE_UNAVAILABLE",
					message: "generation bump was not confirmed",
				},
				consistencyNote: "written-not-globally-visible",
			},
			origin,
		);
	}
	await writeAdminLog(env, actor, {
		action: "kv.bump_gen",
		targetType: "kv_family",
		targetId,
		details: { family: spec.family, gen, newGen },
	});
	return jsonNoStoreResponse(
		{
			ok: true,
			family: spec.family,
			...extra,
			newGen,
			outcome: "invalidated",
			rebuilt: false,
			observedAt: Date.now(),
			consistencyNote: "written-not-globally-visible",
		},
		origin,
	);
}

async function refreshBumpThreadListForum(
	env: Env,
	actor: Awaited<ReturnType<typeof resolveActor>>,
	spec: ReturnType<typeof findFamily> & object,
	action: { kind?: string } | undefined,
	origin: string | undefined,
	ctx: ExecutionContext | undefined,
): Promise<Response> {
	const forumId = Number((action as { forumId?: unknown }).forumId);
	if (!Number.isInteger(forumId) || forumId <= 0) {
		return errorResponse("MISSING_FORUM_ID", 400, undefined, origin);
	}
	const newGen = await bumpThreadListGen(env, forumId);
	return finishGroupBump(env, actor, spec, `thread:list:gen:${forumId}`, newGen, origin, ctx, {
		forumId,
	});
}

async function refreshBumpThreadScoped(
	env: Env,
	actor: Awaited<ReturnType<typeof resolveActor>>,
	spec: ReturnType<typeof findFamily> & object,
	action: { kind?: string } | undefined,
	origin: string | undefined,
	ctx: ExecutionContext | undefined,
): Promise<Response> {
	const threadId = Number((action as { threadId?: unknown }).threadId);
	if (!Number.isInteger(threadId) || threadId <= 0) {
		return errorResponse("MISSING_THREAD_ID", 400, undefined, origin);
	}
	const isMeta = spec.refresh.kind === "bump-thread-meta";
	const newGen = await (isMeta ? bumpThreadMetaGen : bumpPostListGen)(env, threadId);
	return finishGroupBump(
		env,
		actor,
		spec,
		`${isMeta ? "thread:meta" : "post:list"}:gen:${threadId}`,
		newGen,
		origin,
		ctx,
		{ threadId },
	);
}

async function refreshDeleteLiteral(
	env: Env,
	actor: Awaited<ReturnType<typeof resolveActor>>,
	spec: ReturnType<typeof findFamily> & object,
	action: { kind?: string } | undefined,
	origin: string | undefined,
	_ctx: ExecutionContext | undefined,
): Promise<Response> {
	const key = (action as { key?: unknown }).key;
	if (typeof key !== "string" || key.length === 0) {
		return errorResponse("MISSING_KEY", 400, undefined, origin);
	}
	const targetSpec = resolveFamilyForKey(key);
	if (!targetSpec || targetSpec.family !== spec.family) {
		return errorResponse("KV_KEY_FAMILY_MISMATCH", 400, { family: spec.family, key }, origin);
	}
	if (targetSpec.refresh.kind !== "delete-literal") {
		return errorResponse("KV_ACTION_NOT_ALLOWED", 400, { family: spec.family }, origin);
	}
	await env.KV.delete(key);
	const masked = await maskKeyName(key, targetSpec);
	await writeAdminLog(env, actor, {
		action: "kv.delete_key",
		targetType: "kv_key",
		targetId: null,
		details: { family: spec.family, maskedKey: masked },
	});
	return jsonNoStoreResponse(
		{
			ok: true,
			family: spec.family,
			deleted: 1,
			outcome: "deleted",
			rebuilt: false,
			observedAt: Date.now(),
			consistencyNote: "delete-sent-not-globally-visible",
		},
		origin,
	);
}

async function refreshDeleteUserMini(
	env: Env,
	actor: Awaited<ReturnType<typeof resolveActor>>,
	spec: ReturnType<typeof findFamily> & object,
	action: { kind?: string } | undefined,
	origin: string | undefined,
	_ctx: ExecutionContext | undefined,
): Promise<Response> {
	const userId = Number((action as { userId?: unknown }).userId);
	if (!Number.isInteger(userId) || userId <= 0) {
		return errorResponse("MISSING_USER_ID", 400, undefined, origin);
	}
	await invalidateUserCache(env, userId, { strict: true });
	await writeAdminLog(env, actor, {
		action: "kv.delete_key",
		targetType: "kv_key",
		targetId: userId,
		details: { family: spec.family },
	});
	return jsonNoStoreResponse(
		{
			ok: true,
			family: spec.family,
			userId,
			deleted: 1,
			outcome: "deleted",
			rebuilt: false,
			observedAt: Date.now(),
			consistencyNote: "delete-sent-not-globally-visible",
		},
		origin,
	);
}

export const deleteEntry = withEntityAuth(
	kvConfig,
	async (request: Request, env: Env): Promise<Response> => {
		const origin = request.headers.get("Origin") ?? undefined;
		const body = await parseBody(request);
		if (!body) return errorResponse("INVALID_BODY", 400, undefined, origin);
		const familyParam = typeof body.family === "string" ? body.family : null;
		const key = typeof body.key === "string" ? body.key : null;
		if (!familyParam) return errorResponse("MISSING_FAMILY", 400, undefined, origin);
		if (!key) return errorResponse("MISSING_KEY", 400, undefined, origin);
		const spec = findFamily(familyParam);
		if (!spec) return errorResponse("KV_FAMILY_NOT_FOUND", 404, undefined, origin);
		const targetSpec = resolveFamilyForKey(key);
		if (!targetSpec || targetSpec.family !== spec.family) {
			return errorResponse("KV_KEY_FAMILY_MISMATCH", 400, { family: spec.family, key }, origin);
		}
		const gate = canDeleteFamilyEntry(spec);
		if (!gate.allowed) {
			return jsonNoStoreResponse(
				{
					outcome: "not-allowed",
					deletedKeys: [],
					observedAt: Date.now(),
					error: { code: "KV_ACTION_NOT_ALLOWED", message: gate.restriction ?? "not-allowed" },
					consistencyNote: "delete-sent-not-globally-visible",
				},
				origin,
			);
		}
		const actor = resolveActor(request, env);
		const masked = await maskKeyName(key, spec);
		try {
			await deleteCacheEntry(env, key);
		} catch (err) {
			console.warn("[admin/kv] deleteEntry failed", err);
			const code = err instanceof CacheManagementError ? err.code : "KV_DELETE_FAILED";
			const message =
				err instanceof CacheManagementError ? err.message : "KV delete did not confirm";
			await writeAdminLog(env, actor, {
				action: "kv.delete_key",
				targetType: "kv_key",
				targetId: null,
				details: { family: spec.family, maskedKey: masked, outcome: "failed", code },
			});
			return jsonNoStoreResponse(
				{
					outcome: code === "NOT_ALLOWED" ? "not-allowed" : "failed",
					deletedKeys: [],
					observedAt: Date.now(),
					error: { code, message },
					consistencyNote: "delete-sent-not-globally-visible",
				},
				origin,
			);
		}
		await writeAdminLog(env, actor, {
			action: "kv.delete_key",
			targetType: "kv_key",
			targetId: null,
			details: { family: spec.family, maskedKey: masked, outcome: "deleted" },
		});
		return jsonNoStoreResponse(
			{
				outcome: "deleted",
				deletedKeys: [masked],
				observedAt: Date.now(),
				consistencyNote: "delete-sent-not-globally-visible",
			},
			origin,
		);
	},
);
