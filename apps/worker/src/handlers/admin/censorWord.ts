// Admin censor word handlers — CRUD framework + test endpoint
import { resolveActor, writeAdminLog } from "../../lib/adminLog";
import { checkCensorWords } from "../../lib/censor";
import type { EntityConfig } from "../../lib/crud";
import {
	createBatchDeleteHandler,
	createCreateHandler,
	createGetByIdHandler,
	createListHandler,
	createRemoveHandler,
	createUpdateHandler,
	diffUpdateFields,
} from "../../lib/crud";
import type { Env } from "../../lib/env";
import { toCensorWord } from "../../lib/mappers";
import { jsonNoStoreResponse } from "../../lib/response";

import { errorResponse } from "../../middleware/error";

// ─── Validation helpers ──────────────────────────────────────────

const VALID_ACTIONS = new Set(["ban", "replace"]);

function validateFind(value: unknown): string | null {
	if (typeof value !== "string" || value.trim().length < 2) {
		return "find must be at least 2 characters";
	}
	return null;
}

function validateAction(value: unknown): string | null {
	if (typeof value !== "string" || !VALID_ACTIONS.has(value)) {
		return "action must be 'ban' or 'replace'";
	}
	return null;
}

/**
 * If `find` is a regex pattern (starts and ends with /), validate syntax.
 * Returns an error Response or undefined to continue.
 */
function validateRegexSyntax(find: string, origin?: string): Response | undefined {
	if (find.startsWith("/") && find.lastIndexOf("/") > 0) {
		const pattern = find.slice(1, find.lastIndexOf("/"));
		try {
			new RegExp(pattern);
		} catch {
			return errorResponse(
				"CENSOR_WORD_INVALID",
				400,
				{ message: "Invalid regex syntax in find pattern" },
				origin,
			);
		}
	}
	return undefined;
}

/**
 * Check for duplicate `find` value in censor_words table.
 * Returns an error Response if duplicate exists, undefined otherwise.
 */
async function checkDuplicate(
	env: Env,
	find: string,
	excludeId?: number,
	origin?: string,
): Promise<Response | undefined> {
	const existing = await env.DB.prepare("SELECT id FROM censor_words WHERE find = ?")
		.bind(find)
		.first<{ id: number }>();
	if (existing && existing.id !== excludeId) {
		return errorResponse("CENSOR_WORD_DUPLICATE", 409, undefined, origin);
	}
	return undefined;
}

// ─── Entity config ───────────────────────────────────────────────

const censorWordConfig: EntityConfig = {
	table: "censor_words",
	entityName: "CENSOR_WORD",
	auth: "admin",
	columns: "*",
	mapper: toCensorWord,
	notFoundCode: "CENSOR_WORD_NOT_FOUND",
	filters: [
		{ param: "find", column: "find", type: "like" },
		{ param: "action", column: "action", type: "exact" },
	],
	createFields: [
		{
			name: "find",
			column: "find",
			required: true,
			validate: validateFind,
		},
		{
			name: "replacement",
			column: "replacement",
			default: "**",
		},
		{
			name: "action",
			column: "action",
			default: "replace",
			validate: validateAction,
		},
	],
	updateFields: [
		{
			name: "find",
			column: "find",
			validate: validateFind,
		},
		{
			name: "replacement",
			column: "replacement",
		},
		{
			name: "action",
			column: "action",
			validate: validateAction,
		},
	],
	canDelete: true,
	batchDelete: true,

	// ─── Lifecycle hooks ─────────────────────────────────────

	async beforeCreate(data, env, origin) {
		const find = data.find as string;

		// Validate regex syntax
		const regexErr = validateRegexSyntax(find, origin);
		if (regexErr) return regexErr;

		// Check duplicate
		const dupErr = await checkDuplicate(env, find, undefined, origin);
		if (dupErr) return dupErr;

		// If action is ban, ignore replacement
		if (data.action === "ban") {
			data.replacement = "";
		}

		// Auto-fill admin fields (no user context in worker)
		data.admin_id = 0;
		data.admin_name = "System";
		data.created_at = Math.floor(Date.now() / 1000);
	},

	async beforeUpdate(id, data, existing, env, origin) {
		const find = (data.find as string | undefined) ?? (existing.find as string);

		// Validate regex syntax if find is being changed
		if (data.find !== undefined) {
			const regexErr = validateRegexSyntax(find, origin);
			if (regexErr) return regexErr;

			// Check duplicate only if find is changing
			const dupErr = await checkDuplicate(env, find, id, origin);
			if (dupErr) return dupErr;
		}

		// If action is changing to ban, clear replacement
		const action = (data.action as string | undefined) ?? (existing.action as string);
		if (action === "ban") {
			data.replacement = "";
		}
	},

	async afterCreate(id, data, env, _origin, request) {
		if (!request) return;
		await writeAdminLog(env, resolveActor(request, env), {
			action: "censor_word.create",
			targetType: "censor_word",
			targetId: id,
			details: {
				find: data.find ?? null,
				replacement: data.replacement ?? "",
				action: data.action ?? "replace",
			},
		});
	},

	async afterUpdate(id, _data, existing, env, _origin, request, body) {
		if (!request || !body) return;
		const details = diffUpdateFields(censorWordConfig.updateFields ?? [], body, existing);
		if (!details) return;
		await writeAdminLog(env, resolveActor(request, env), {
			action: "censor_word.update",
			targetType: "censor_word",
			targetId: id,
			details,
		});
	},

	async afterDelete(id, existing, env, _origin, request) {
		if (!request) return;
		await writeAdminLog(env, resolveActor(request, env), {
			action: "censor_word.delete",
			targetType: "censor_word",
			targetId: id,
			details: {
				find: existing.find ?? null,
				replacement: existing.replacement ?? "",
				action: existing.action ?? null,
			},
		});
	},

	async afterBatchDelete(deletedRows, env, _origin, request) {
		if (!request) return;
		const ids = deletedRows.map((row) => row.id as number);
		await writeAdminLog(env, resolveActor(request, env), {
			action: "censor_word.batch_delete",
			targetType: "censor_word",
			targetId: null,
			details: { ids, count: ids.length },
		});
	},
};

// ─── CRUD handlers (factory-generated) ───────────────────────────

export const list = createListHandler(censorWordConfig);
export const getById = createGetByIdHandler(censorWordConfig);
export const create = createCreateHandler(censorWordConfig);
export const update = createUpdateHandler(censorWordConfig);
export const remove = createRemoveHandler(censorWordConfig);
export const batchDelete = createBatchDeleteHandler(censorWordConfig);

// ─── Custom endpoint ─────────────────────────────────────────────

/** #60 POST /api/admin/censor-words/test — test content against censor rules */
export const test = async (request: Request, env: Env): Promise<Response> => {
	const origin = request.headers.get("Origin") ?? undefined;

	let body: Record<string, unknown>;
	try {
		body = (await request.json()) as Record<string, unknown>;
	} catch {
		return errorResponse("INVALID_BODY", 400, { message: "Invalid JSON body" }, origin);
	}

	const { content } = body;
	if (typeof content !== "string" || content.length === 0) {
		return errorResponse(
			"INVALID_BODY",
			400,
			{ message: "content is required and must be a non-empty string" },
			origin,
		);
	}

	const result = await checkCensorWords(content, env);
	return jsonNoStoreResponse(result, origin);
};
