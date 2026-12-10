// Admin handlers for `forum_thread_types` (list, create, update, delete, reorder, 4-switch config).

import { resolveActor, writeAdminLog } from "../../lib/adminLog";
import { invalidateAdminEntityCache, readAdminEntity } from "../../lib/cache/admin-entity-read";
import { bumpForumTreeGen, bumpThreadListGen } from "../../lib/cache/invalidate";
import { confirmedBatch, confirmedRun } from "../../lib/d1-write";
import type { Env } from "../../lib/env";
import { parsePathSegment } from "../../lib/parseId";
import { jsonNoStoreResponse } from "../../lib/response";
import { errorResponse } from "../../middleware/error";
import { invalidateThreadTypesCache } from "../forum";

const MAX_REORDER_ITEMS = 200;
const MAX_NAME_LEN = 100;
const MAX_ICON_LEN = 200;

interface ThreadTypeRow {
	id: number;
	forum_id: number;
	source_typeid: number;
	name: string;
	display_order: number;
	icon: string | null;
	enabled: number;
	moderator_only: number;
}

interface AdminThreadTypeDto {
	id: number;
	forumId: number;
	sourceTypeid: number;
	name: string;
	displayOrder: number;
	icon: string;
	enabled: boolean;
	moderatorOnly: boolean;
}

interface ForumGateRow {
	id: number;
	thread_types_enabled: number;
	thread_types_required: number;
	thread_types_listable: number;
	thread_types_prefix: number;
}

function rowToDto(r: ThreadTypeRow): AdminThreadTypeDto {
	return {
		id: r.id,
		forumId: r.forum_id,
		sourceTypeid: r.source_typeid,
		name: r.name,
		displayOrder: r.display_order,
		icon: r.icon ?? "",
		enabled: r.enabled === 1,
		moderatorOnly: r.moderator_only === 1,
	};
}

// ─── Shared Helpers ──────────────────────────────────────────────

function isNonNegInt(v: unknown): v is number {
	return typeof v === "number" && Number.isInteger(v) && v >= 0;
}

function validateNameField(v: unknown): string | null {
	if (typeof v !== "string" || v.trim().length === 0) return "name is required";
	if (v.length > MAX_NAME_LEN) return `name must be at most ${MAX_NAME_LEN} characters`;
	return null;
}

function validateIconField(v: unknown): string | null {
	if (typeof v !== "string") return "icon must be a string";
	if (v.length > MAX_ICON_LEN) return `icon must be at most ${MAX_ICON_LEN} characters`;
	return null;
}

function validateBoolFlag(v: unknown, field: string): string | null {
	return typeof v !== "boolean" ? `${field} must be a boolean` : null;
}

function parsePositiveId(
	request: Request,
	fromEnd: number,
	message: string,
	origin?: string,
): number | Response {
	const id = parsePathSegment(request, fromEnd);
	if (!id || id <= 0) return errorResponse("INVALID_REQUEST", 400, { message }, origin);
	return id;
}

async function parseStrictBody<T extends Record<string, unknown>>(
	request: Request,
	allowedKeys: Set<string>,
	origin?: string,
): Promise<T | Response> {
	let body: T;
	try {
		body = (await request.json()) as T;
	} catch {
		return errorResponse("INVALID_BODY", 400, { message: "Invalid JSON body" }, origin);
	}
	for (const k of Object.keys(body)) {
		if (!allowedKeys.has(k)) {
			return errorResponse("INVALID_BODY", 400, { message: `Unknown field: ${k}` }, origin);
		}
	}
	return body;
}

async function invalidateThreadTypeCaches(
	env: Env,
	forumId: number,
	result: D1Result | D1Result[],
	options: { bumpList?: boolean; extraAdmin?: string[]; catalogEnabled?: boolean } = {},
): Promise<void> {
	const { bumpList = true, extraAdmin = [], catalogEnabled = true } = options;
	const rows = Array.isArray(result) ? result : [result];
	const changed = rows.some((row) => (row.meta?.changes ?? 0) > 0);
	const ops: Promise<unknown>[] = [bumpForumTreeGen(env), invalidateThreadTypesCache(env, forumId)];
	if (bumpList) ops.push(bumpThreadListGen(env, forumId));
	if (catalogEnabled && changed) {
		for (const resource of ["forum_thread_types", ...extraAdmin]) {
			ops.push(invalidateAdminEntityCache(env, resource));
		}
	}
	await Promise.all(ops);
}

function loadForumGate(env: Env, forumId: number): Promise<ForumGateRow | null> {
	return env.DB.prepare(
		`SELECT id, thread_types_enabled, thread_types_required,
		        thread_types_listable, thread_types_prefix
		 FROM forums WHERE id = ?`,
	)
		.bind(forumId)
		.first<ForumGateRow>();
}

function loadTypeRow(env: Env, id: number): Promise<ThreadTypeRow | null> {
	return env.DB.prepare(
		`SELECT id, forum_id, source_typeid, name, display_order, icon, enabled, moderator_only
		 FROM forum_thread_types WHERE id = ?`,
	)
		.bind(id)
		.first<ThreadTypeRow>();
}

function gateToConfig(gate: Omit<ForumGateRow, "id">) {
	return {
		enabled: gate.thread_types_enabled === 1,
		required: gate.thread_types_required === 1,
		listable: gate.thread_types_listable === 1,
		prefix: gate.thread_types_prefix === 1,
	};
}

// ─── List ─────────────────────────────────────────────────────────

export async function loadAdminThreadTypes(env: Env, forumId: number) {
	const forum = await loadForumGate(env, forumId);
	if (!forum) return null;
	const rows = await env.DB.prepare(
		`SELECT id, forum_id, source_typeid, name, display_order, icon, enabled, moderator_only
			 FROM forum_thread_types
			 WHERE forum_id = ?
			 ORDER BY display_order ASC, id ASC`,
	)
		.bind(forumId)
		.all<ThreadTypeRow>();

	if (!rows.success) throw new Error("Admin thread types could not be loaded");
	return { forumId, config: gateToConfig(forum), types: rows.results.map(rowToDto) };
}

export const list = async (
	request: Request,
	env: Env,
	ctx?: ExecutionContext,
): Promise<Response> => {
	const origin = request.headers.get("Origin") ?? undefined;
	const forumId = parsePositiveId(request, 1, "Invalid forum ID", origin);
	if (forumId instanceof Response) return forumId;

	const data = await readAdminEntity<Awaited<ReturnType<typeof loadAdminThreadTypes>>>(env, ctx, {
		family: "admin:thread-types",
		params: { forumId },
		scope: "admin",
	});
	if (!data) return errorResponse("FORUM_NOT_FOUND", 404, undefined, origin);
	return jsonNoStoreResponse(data, origin);
};

// ─── Create ───────────────────────────────────────────────────────

const ALLOWED_CREATE_KEYS = new Set([
	"name",
	"displayOrder",
	"icon",
	"moderatorOnly",
	"sourceTypeid",
]);

function validateCreateFields(body: Record<string, unknown>):
	| {
			name: string;
			displayOrder: number;
			icon: string;
			moderatorOnly: boolean;
			sourceTypeid: number;
	  }
	| string {
	const nameErr = validateNameField(body.name);
	if (nameErr) return nameErr;
	const displayOrder = body.displayOrder === undefined ? 0 : body.displayOrder;
	if (!isNonNegInt(displayOrder)) return "displayOrder must be a non-negative integer";
	const icon = body.icon === undefined ? "" : body.icon;
	const iconErr = validateIconField(icon);
	if (iconErr) return iconErr;
	const moderatorOnly = body.moderatorOnly === undefined ? false : body.moderatorOnly;
	const moderatorOnlyErr = validateBoolFlag(moderatorOnly, "moderatorOnly");
	if (moderatorOnlyErr) return moderatorOnlyErr;
	const sourceTypeid = body.sourceTypeid === undefined ? 0 : body.sourceTypeid;
	if (!isNonNegInt(sourceTypeid)) return "sourceTypeid must be a non-negative integer";
	return {
		name: body.name as string,
		displayOrder,
		icon: icon as string,
		moderatorOnly: moderatorOnly as boolean,
		sourceTypeid,
	};
}

export const create = async (request: Request, env: Env): Promise<Response> => {
	const origin = request.headers.get("Origin") ?? undefined;
	const forumId = parsePositiveId(request, 1, "Invalid forum ID", origin);
	if (forumId instanceof Response) return forumId;

	const body = await parseStrictBody(request, ALLOWED_CREATE_KEYS, origin);
	if (body instanceof Response) return body;

	const validated = validateCreateFields(body);
	if (typeof validated === "string") {
		return errorResponse("INVALID_BODY", 400, { message: validated }, origin);
	}
	const { name, displayOrder, icon, moderatorOnly, sourceTypeid } = validated;

	const forum = await loadForumGate(env, forumId);
	if (!forum) return errorResponse("FORUM_NOT_FOUND", 404, undefined, origin);

	if (sourceTypeid !== 0) {
		const dup = await env.DB.prepare(
			"SELECT id FROM forum_thread_types WHERE forum_id = ? AND source_typeid = ?",
		)
			.bind(forumId, sourceTypeid)
			.first<{ id: number }>();
		if (dup) {
			return errorResponse(
				"THREAD_TYPE_DUPLICATE_SOURCE_TYPEID",
				409,
				{ existingId: dup.id },
				origin,
			);
		}
	}

	// (forum_id, source_typeid) is UNIQUE: default-create inserts placeholder 0 then rewrites to newId.
	const insertRes = await confirmedRun(
		env.DB.prepare(
			`INSERT INTO forum_thread_types
			   (forum_id, source_typeid, name, display_order, icon, enabled, moderator_only)
			 VALUES (?, ?, ?, ?, ?, 1, ?)`,
		).bind(forumId, sourceTypeid, name, displayOrder, icon, moderatorOnly ? 1 : 0),
	);

	const newId = insertRes.meta?.last_row_id;
	if (!newId || typeof newId !== "number") {
		return errorResponse(
			"INTERNAL_ERROR",
			500,
			{ message: "Failed to create thread type" },
			origin,
		);
	}

	if (sourceTypeid === 0) {
		await confirmedRun(
			env.DB.prepare("UPDATE forum_thread_types SET source_typeid = ? WHERE id = ?").bind(
				newId,
				newId,
			),
		);
	}

	await invalidateThreadTypeCaches(env, forumId, insertRes);

	const created = await loadTypeRow(env, newId);
	if (!created) {
		return errorResponse(
			"INTERNAL_ERROR",
			500,
			{ message: "Failed to read back created row" },
			origin,
		);
	}

	await writeAdminLog(env, resolveActor(request, env), {
		action: "thread_type.create",
		targetType: "forum_thread_type",
		targetId: newId,
		details: {
			forumId,
			threadTypeId: created.id,
			sourceTypeid: created.source_typeid,
			name: created.name,
			displayOrder: created.display_order,
			moderatorOnly: created.moderator_only === 1,
			iconLength: created.icon ? created.icon.length : 0,
		},
	});

	return jsonNoStoreResponse(rowToDto(created), origin, undefined, 201);
};

// ─── Update ───────────────────────────────────────────────────────

const ALLOWED_UPDATE_KEYS = new Set(["name", "displayOrder", "icon", "moderatorOnly", "enabled"]);

type UpdateFieldKey = "name" | "displayOrder" | "icon" | "moderatorOnly" | "enabled";

type FieldOutcome =
	| { errorMessage: string }
	| { skip: true }
	| { column: string; bind: unknown; bumpsList: boolean };

const updateHandlers: Record<
	UpdateFieldKey,
	(raw: unknown, existing: ThreadTypeRow) => FieldOutcome
> = {
	name: (raw, existing) => {
		const err = validateNameField(raw);
		if (err) return { errorMessage: err };
		return raw === existing.name
			? { skip: true }
			: { column: "name = ?", bind: raw, bumpsList: true };
	},
	displayOrder: (raw, existing) => {
		if (!isNonNegInt(raw)) return { errorMessage: "displayOrder must be a non-negative integer" };
		return raw === existing.display_order
			? { skip: true }
			: { column: "display_order = ?", bind: raw, bumpsList: true };
	},
	icon: (raw, existing) => {
		const err = validateIconField(raw);
		if (err) return { errorMessage: err };
		return raw === (existing.icon ?? "")
			? { skip: true }
			: { column: "icon = ?", bind: raw, bumpsList: false };
	},
	moderatorOnly: (raw, existing) => {
		const err = validateBoolFlag(raw, "moderatorOnly");
		if (err) return { errorMessage: err };
		const next = raw ? 1 : 0;
		return next === existing.moderator_only
			? { skip: true }
			: { column: "moderator_only = ?", bind: next, bumpsList: false };
	},
	enabled: (raw, existing) => {
		const err = validateBoolFlag(raw, "enabled");
		if (err) return { errorMessage: err };
		const next = raw ? 1 : 0;
		return next === existing.enabled
			? { skip: true }
			: { column: "enabled = ?", bind: next, bumpsList: true };
	},
};

function collectUpdateFields(body: Record<string, unknown>, existing: ThreadTypeRow) {
	const sets: string[] = [];
	const binds: unknown[] = [];
	let bumpsList = false;

	for (const key of Object.keys(updateHandlers) as UpdateFieldKey[]) {
		const raw = body[key];
		if (raw === undefined) continue;
		const outcome = updateHandlers[key](raw, existing);
		if ("errorMessage" in outcome) return { errorMessage: outcome.errorMessage };
		if ("skip" in outcome) continue;
		sets.push(outcome.column);
		binds.push(outcome.bind);
		if (outcome.bumpsList) bumpsList = true;
	}
	return { sets, binds, bumpsList };
}

function buildUpdateAuditDiff(existing: ThreadTypeRow, finalRow: ThreadTypeRow) {
	const changedFields: string[] = [];
	const before: Record<string, unknown> = {};
	const after: Record<string, unknown> = {};
	const pairs: [string, unknown, unknown, string?][] = [
		["name", existing.name, finalRow.name],
		["displayOrder", existing.display_order, finalRow.display_order],
		["icon", (existing.icon ?? "").length, (finalRow.icon ?? "").length, "iconLength"],
		["moderatorOnly", existing.moderator_only === 1, finalRow.moderator_only === 1],
		["enabled", existing.enabled === 1, finalRow.enabled === 1],
	];
	for (const [field, prevVal, nextVal, diffKey] of pairs) {
		const same =
			field === "icon" ? (existing.icon ?? "") === (finalRow.icon ?? "") : prevVal === nextVal;
		if (same) continue;
		changedFields.push(field);
		const key = diffKey ?? field;
		before[key] = prevVal;
		after[key] = nextVal;
	}
	return { changedFields, before, after };
}

export const update = async (request: Request, env: Env): Promise<Response> => {
	const origin = request.headers.get("Origin") ?? undefined;
	const id = parsePositiveId(request, 0, "Invalid id", origin);
	if (id instanceof Response) return id;

	const body = await parseStrictBody(request, ALLOWED_UPDATE_KEYS, origin);
	if (body instanceof Response) return body;

	const existing = await loadTypeRow(env, id);
	if (!existing) return errorResponse("THREAD_TYPE_NOT_FOUND", 404, undefined, origin);

	const collected = collectUpdateFields(body, existing);
	if ("errorMessage" in collected) {
		return errorResponse("INVALID_BODY", 400, { message: collected.errorMessage }, origin);
	}
	const { sets, binds, bumpsList } = collected;
	if (sets.length === 0) return jsonNoStoreResponse(rowToDto(existing), origin);

	binds.push(id);
	const written = await confirmedRun(
		env.DB.prepare(`UPDATE forum_thread_types SET ${sets.join(", ")} WHERE id = ?`).bind(...binds),
	);
	await invalidateThreadTypeCaches(env, existing.forum_id, written, { bumpList: bumpsList });

	const finalRow = (await loadTypeRow(env, id)) ?? existing;
	await writeAdminLog(env, resolveActor(request, env), {
		action: "thread_type.update",
		targetType: "forum_thread_type",
		targetId: id,
		details: {
			forumId: existing.forum_id,
			threadTypeId: id,
			sourceTypeid: existing.source_typeid,
			...buildUpdateAuditDiff(existing, finalRow),
		},
	});

	return jsonNoStoreResponse(rowToDto(finalRow), origin);
};

// ─── Delete ───────────────────────────────────────────────────────

export const remove = async (request: Request, env: Env): Promise<Response> => {
	const origin = request.headers.get("Origin") ?? undefined;
	const id = parsePositiveId(request, 0, "Invalid id", origin);
	if (id instanceof Response) return id;

	const existing = await loadTypeRow(env, id);
	if (!existing) return errorResponse("THREAD_TYPE_NOT_FOUND", 404, undefined, origin);

	const refs = await env.DB.prepare(
		"SELECT COUNT(*) as cnt FROM threads WHERE forum_id = ? AND type_id = ?",
	)
		.bind(existing.forum_id, id)
		.first<{ cnt: number }>();
	const threadCount = refs?.cnt ?? 0;

	if (threadCount > 0) {
		// Soft-disable when referenced so legacy threads keep type_name resolution.
		const wasEnabled = existing.enabled === 1;
		if (wasEnabled) {
			const written = await confirmedRun(
				env.DB.prepare("UPDATE forum_thread_types SET enabled = 0 WHERE id = ?").bind(id),
			);
			await invalidateThreadTypeCaches(env, existing.forum_id, written);
		}
		await writeAdminLog(env, resolveActor(request, env), {
			action: "thread_type.delete",
			targetType: "forum_thread_type",
			targetId: id,
			details: {
				forumId: existing.forum_id,
				threadTypeId: id,
				sourceTypeid: existing.source_typeid,
				name: existing.name,
				mode: "soft_disable",
				mutated: wasEnabled,
				threadCount,
			},
		});
		return jsonNoStoreResponse({ deleted: false, softDisabled: true, id, threadCount }, origin);
	}

	const written = await confirmedRun(
		env.DB.prepare("DELETE FROM forum_thread_types WHERE id = ?").bind(id),
	);
	await invalidateThreadTypeCaches(env, existing.forum_id, written);
	await writeAdminLog(env, resolveActor(request, env), {
		action: "thread_type.delete",
		targetType: "forum_thread_type",
		targetId: id,
		details: {
			forumId: existing.forum_id,
			threadTypeId: id,
			sourceTypeid: existing.source_typeid,
			name: existing.name,
			mode: "hard_delete",
			mutated: true,
			threadCount: 0,
		},
	});

	return jsonNoStoreResponse({ deleted: true, softDisabled: false, id }, origin);
};

// ─── Reorder ──────────────────────────────────────────────────────

export const reorder = async (request: Request, env: Env): Promise<Response> => {
	const origin = request.headers.get("Origin") ?? undefined;
	const forumId = parsePositiveId(request, 2, "Invalid forum ID", origin);
	if (forumId instanceof Response) return forumId;

	let body: { ids?: unknown };
	try {
		body = (await request.json()) as { ids?: unknown };
	} catch {
		return errorResponse("INVALID_BODY", 400, { message: "Invalid JSON body" }, origin);
	}

	const { ids } = body;
	if (!Array.isArray(ids) || ids.length === 0) {
		return errorResponse("INVALID_BODY", 400, { message: "ids must be a non-empty array" }, origin);
	}
	if (ids.length > MAX_REORDER_ITEMS) {
		return errorResponse(
			"BATCH_LIMIT_EXCEEDED",
			400,
			{ message: `Maximum ${MAX_REORDER_ITEMS} items per batch` },
			origin,
		);
	}

	const seen = new Set<number>();
	for (const v of ids) {
		if (!isNonNegInt(v) || v <= 0) {
			return errorResponse(
				"INVALID_BODY",
				400,
				{ message: "Each id must be a positive integer" },
				origin,
			);
		}
		if (seen.has(v)) {
			return errorResponse("INVALID_BODY", 400, { message: `Duplicate id: ${v}` }, origin);
		}
		seen.add(v);
	}
	const orderedIds = ids as number[];

	const owned = await env.DB.prepare(
		"SELECT id, display_order FROM forum_thread_types WHERE forum_id = ?",
	)
		.bind(forumId)
		.all<{ id: number; display_order: number }>();
	if (!owned.success) throw new Error("Thread types could not be loaded");
	const ownedRows = owned.results ?? [];
	const ownedSet = new Set<number>(ownedRows.map((r) => r.id));
	const orderById = new Map(ownedRows.map((r) => [r.id, r.display_order]));
	const orderUnchanged = orderedIds.every((id, idx) => orderById.get(id) === idx);

	if (orderedIds.length !== ownedSet.size) {
		return errorResponse(
			"INVALID_BODY",
			400,
			{
				message: `ids must include every thread type in this forum (got ${orderedIds.length}, expected ${ownedSet.size})`,
			},
			origin,
		);
	}
	for (const id of orderedIds) {
		if (!ownedSet.has(id)) {
			return errorResponse("THREAD_TYPE_FORUM_MISMATCH", 400, { id }, origin);
		}
	}

	const batch = await confirmedBatch(
		env,
		orderedIds.map((id, idx) =>
			env.DB.prepare("UPDATE forum_thread_types SET display_order = ? WHERE id = ?").bind(idx, id),
		),
	);
	await invalidateThreadTypeCaches(env, forumId, batch, { catalogEnabled: !orderUnchanged });

	await writeAdminLog(env, resolveActor(request, env), {
		action: "thread_type.reorder",
		targetType: "forum",
		targetId: forumId,
		details: { forumId, count: orderedIds.length, orderedIds },
	});

	return jsonNoStoreResponse({ updated: true, count: orderedIds.length }, origin);
};

// ─── 4-switch config ──────────────────────────────────────────────

const CONFIG_FLAG_FIELDS = [
	["enabled", "thread_types_enabled"],
	["required", "thread_types_required"],
	["listable", "thread_types_listable"],
	["prefix", "thread_types_prefix"],
] as const;

const ALLOWED_CONFIG_KEYS = new Set(CONFIG_FLAG_FIELDS.map(([k]) => k));

export const updateConfig = async (request: Request, env: Env): Promise<Response> => {
	const origin = request.headers.get("Origin") ?? undefined;
	const forumId = parsePositiveId(request, 1, "Invalid forum ID", origin);
	if (forumId instanceof Response) return forumId;

	const body = await parseStrictBody(request, ALLOWED_CONFIG_KEYS, origin);
	if (body instanceof Response) return body;

	for (const [bodyKey] of CONFIG_FLAG_FIELDS) {
		const raw = body[bodyKey];
		if (raw !== undefined && typeof raw !== "boolean") {
			return errorResponse(
				"INVALID_BODY",
				400,
				{ message: `${bodyKey} must be a boolean` },
				origin,
			);
		}
	}

	const forum = await loadForumGate(env, forumId);
	if (!forum) return errorResponse("FORUM_NOT_FOUND", 404, undefined, origin);

	// Invariant: thread_types_required=1 requires thread_types_enabled=1 against merged state.
	const mergedEnabled =
		body.enabled === undefined ? forum.thread_types_enabled === 1 : body.enabled === true;
	const mergedRequired =
		body.required === undefined ? forum.thread_types_required === 1 : body.required === true;
	if (mergedRequired && !mergedEnabled) {
		return errorResponse(
			"THREAD_TYPE_REQUIRED_NEEDS_ENABLED",
			400,
			{ message: "thread_types_required=1 requires thread_types_enabled=1" },
			origin,
		);
	}

	const sets: string[] = [];
	const binds: unknown[] = [];
	for (const [bodyKey, column] of CONFIG_FLAG_FIELDS) {
		const raw = body[bodyKey];
		if (raw === undefined) continue;
		const next = raw ? 1 : 0;
		if (next !== forum[column]) {
			sets.push(`${column} = ?`);
			binds.push(next);
		}
	}

	const changed = sets.length > 0;
	if (changed) {
		binds.push(forumId);
		const written = await confirmedRun(
			env.DB.prepare(`UPDATE forums SET ${sets.join(", ")} WHERE id = ?`).bind(...binds),
		);
		await invalidateThreadTypeCaches(env, forumId, written, { extraAdmin: ["forums"] });
	}

	const after = (await loadForumGate(env, forumId)) ?? forum;
	const beforeCfg = gateToConfig(forum);
	const afterCfg = gateToConfig(after);
	const changedFlags = CONFIG_FLAG_FIELDS.map(([k]) => k).filter(
		(k) => beforeCfg[k] !== afterCfg[k],
	);

	await writeAdminLog(env, resolveActor(request, env), {
		action: "thread_type.config",
		targetType: "forum",
		targetId: forumId,
		details: {
			forumId,
			mutated: changed,
			changedFlags,
			before: beforeCfg,
			after: afterCfg,
		},
	});

	return jsonNoStoreResponse({ forumId, config: afterCfg }, origin);
};
