// Admin announcement handlers — §9 Announcements
// Uses CRUD framework for full CRUD operations.
// Supports scheduling (start_at/end_at), forum targeting, and sticky sorting.

import { resolveActor, writeAdminLog } from "../../lib/adminLog";
import { adminListQuery, readAdminEntity } from "../../lib/cache/admin-entity-read";
import type { AdminEntityList, EntityConfig, FieldDef } from "../../lib/crud";
import {
	createBatchDeleteHandler,
	createCreateHandler,
	createGetByIdHandler,
	createRemoveHandler,
	createUpdateHandler,
	diffUpdateFields,
} from "../../lib/crud";
import type { Env } from "../../lib/env";
import { paginatedNoStoreResponse } from "../../lib/response";

import { errorResponse } from "../../middleware/error";

// ─── Column list ──────────────────────────────────────────────────

const ANNOUNCEMENT_COLUMNS = `
	id, title, content, forum_ids, sticky, start_at, end_at,
	status, author_id, author_name, created_at, updated_at
`
	.replace(/\s+/g, " ")
	.trim();

// ─── Mapper ───────────────────────────────────────────────────────

function toAnnouncement(row: Record<string, unknown>) {
	return {
		id: row.id as number,
		title: row.title as string,
		content: row.content as string,
		forumIds: row.forum_ids as string,
		sticky: row.sticky as number,
		startAt: row.start_at as number | null,
		endAt: row.end_at as number | null,
		status: row.status as number,
		authorId: row.author_id as number,
		authorName: row.author_name as string,
		createdAt: row.created_at as number,
		updatedAt: row.updated_at as number,
	};
}

// ─── Entity Config ────────────────────────────────────────────────

const ANNOUNCEMENT_MUTABLE_FIELDS: FieldDef[] = [
	{
		name: "title",
		column: "title",
		validate: (v) => {
			if (typeof v !== "string") return "title must be a string";
			if (v.trim().length === 0) return "title cannot be empty";
			if (v.length > 200) return "title must be at most 200 characters";
			return null;
		},
	},
	{
		name: "content",
		column: "content",
		validate: (v) => {
			if (typeof v !== "string") return "content must be a string";
			if (v.length > 10000) return "content must be at most 10000 characters";
			return null;
		},
	},
	{
		name: "forumIds",
		column: "forum_ids",
		validate: (v) => (typeof v !== "string" ? "forumIds must be a string" : null),
	},
	{
		name: "sticky",
		column: "sticky",
		validate: (v) => (typeof v !== "number" ? "sticky must be a number" : null),
	},
	{
		name: "startAt",
		column: "start_at",
		validate: (v) =>
			v !== null && typeof v !== "number" ? "startAt must be a number or null" : null,
	},
	{
		name: "endAt",
		column: "end_at",
		validate: (v) =>
			v !== null && typeof v !== "number" ? "endAt must be a number or null" : null,
	},
	{
		name: "status",
		column: "status",
		validate: (v) => (typeof v !== "number" ? "status must be a number" : null),
	},
];

const ANNOUNCEMENT_CREATE_DEFAULTS: Record<string, { required?: boolean; default?: unknown }> = {
	title: { required: true },
	content: { default: "" },
	forumIds: { default: "" },
	sticky: { default: 0 },
	startAt: { default: null },
	endAt: { default: null },
	status: { default: 1 },
};

const announcementConfig: EntityConfig = {
	table: "announcements",
	entityName: "ANNOUNCEMENT",
	auth: "admin",
	columns: ANNOUNCEMENT_COLUMNS,
	mapper: toAnnouncement,
	notFoundCode: "ANNOUNCEMENT_NOT_FOUND",

	filters: [{ param: "status", column: "status", type: "exact", parse: "int" }],
	listSort: "sticky DESC, created_at DESC",

	createFields: [
		...ANNOUNCEMENT_MUTABLE_FIELDS.map((f) => ({ ...f, ...ANNOUNCEMENT_CREATE_DEFAULTS[f.name] })),
		{ name: "authorId", column: "author_id", default: 0 },
		{ name: "authorName", column: "author_name", default: "" },
	],
	updateFields: ANNOUNCEMENT_MUTABLE_FIELDS,

	canDelete: true,
	batchDelete: true,
	batchLimit: 100,

	beforeCreate: async (data) => {
		const now = Math.floor(Date.now() / 1000);
		data.created_at = now;
		data.updated_at = now;
		return undefined;
	},

	afterCreate: async (id, data, env, _origin, request) => {
		if (!request) return;
		const title = typeof data.title === "string" ? data.title : "";
		const content = typeof data.content === "string" ? data.content : "";
		await writeAdminLog(env, resolveActor(request, env), {
			action: "announcement.create",
			targetType: "announcement",
			targetId: id,
			details: {
				titleLength: title.length,
				bodyLength: content.length,
				status: data.status ?? 1,
				sticky: data.sticky ?? 0,
				forumIds: data.forum_ids ?? "",
				startAt: data.start_at ?? null,
				endAt: data.end_at ?? null,
			},
		});
	},

	beforeUpdate: async (_id, data) => {
		data.updated_at = Math.floor(Date.now() / 1000);
		return undefined;
	},

	afterUpdate: async (id, _data, existing, env, _origin, request, body) => {
		if (!request || !body) return;
		const details = diffUpdateFields(ANNOUNCEMENT_MUTABLE_FIELDS, body, existing, {
			title: "title",
			content: "body",
		});
		if (!details) return;
		await writeAdminLog(env, resolveActor(request, env), {
			action: "announcement.update",
			targetType: "announcement",
			targetId: id,
			details,
		});
	},

	afterDelete: async (id, existing, env, _origin, request) => {
		if (!request) return;
		const title = typeof existing.title === "string" ? existing.title : "";
		const content = typeof existing.content === "string" ? existing.content : "";
		await writeAdminLog(env, resolveActor(request, env), {
			action: "announcement.delete",
			targetType: "announcement",
			targetId: id,
			details: {
				titleLength: title.length,
				bodyLength: content.length,
				status: existing.status ?? null,
				sticky: existing.sticky ?? null,
			},
		});
	},

	afterBatchDelete: async (deletedRows, env, _origin, request) => {
		if (!request) return;
		const ids = deletedRows.map((row) => row.id as number);
		await writeAdminLog(env, resolveActor(request, env), {
			action: "announcement.batch_delete",
			targetType: "announcement",
			targetId: null,
			details: { ids, count: ids.length },
		});
	},
};

// ─── GET /api/admin/announcements ─────────────────────────────────
// Custom list handler: supports status filter, active-only filter.

export async function loadAdminAnnouncements(env: Env, query: string): Promise<AdminEntityList> {
	const searchParams = new URLSearchParams(query);
	const conditions: string[] = [];
	const params: unknown[] = [];

	// Filter: status
	const statusFilter = searchParams.get("status");
	if (statusFilter !== null) {
		const status = Number.parseInt(statusFilter, 10);
		if (!Number.isNaN(status)) {
			conditions.push("status = ?");
			params.push(status);
		}
	}

	// Filter: active (currently within start_at/end_at window)
	const activeOnly = searchParams.get("active") === "1";
	if (activeOnly) {
		const now = Math.floor(Date.now() / 1000);
		conditions.push("status = 1");
		conditions.push("(start_at IS NULL OR start_at <= ?)");
		conditions.push("(end_at IS NULL OR end_at > ?)");
		params.push(now, now);
	}

	// Filter: forumId (check if forum_ids contains this ID)
	const forumIdFilter = searchParams.get("forumId");
	if (forumIdFilter) {
		// forum_ids is stored as comma-separated string like "1,2,3" or empty for all
		// Empty forum_ids means announcement applies to all forums
		conditions.push(
			"(forum_ids = '' OR forum_ids LIKE ? OR forum_ids LIKE ? OR forum_ids LIKE ? OR forum_ids = ?)",
		);
		params.push(
			`${forumIdFilter},%`, // starts with ID
			`%,${forumIdFilter},%`, // contains ID in middle
			`%,${forumIdFilter}`, // ends with ID
			forumIdFilter, // exact single ID
		);
	}

	const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

	// Pagination
	const page = Number(searchParams.get("page"));
	const limit = Number(searchParams.get("limit"));

	const [countResult, result] = await Promise.all([
		env.DB.prepare(`SELECT COUNT(*) as total FROM announcements ${whereClause}`)
			.bind(...params)
			.first<{ total: number }>(),
		env.DB.prepare(
			`SELECT ${ANNOUNCEMENT_COLUMNS} FROM announcements ${whereClause} ORDER BY sticky DESC, created_at DESC LIMIT ? OFFSET ?`,
		)
			.bind(...params, limit, (page - 1) * limit)
			.all(),
	]);
	if (
		!result.success ||
		!countResult ||
		!Number.isSafeInteger(countResult.total) ||
		countResult.total < 0
	) {
		throw new Error("Admin announcements could not be loaded");
	}
	return {
		items: result.results.map((r) => toAnnouncement(r as Record<string, unknown>)),
		total: countResult.total,
		page,
		limit,
		paginated: true,
	};
}

export const list = async (
	request: Request,
	env: Env,
	ctx?: ExecutionContext,
): Promise<Response> => {
	const origin = request.headers.get("Origin") ?? undefined;
	let query: string;
	try {
		query = adminListQuery(announcementConfig, new URL(request.url).searchParams);
	} catch {
		return errorResponse("INVALID_REQUEST", 400, { message: "Invalid pagination" }, origin);
	}
	const data = await readAdminEntity<AdminEntityList>(env, ctx, {
		family: "admin:entity:list",
		params: { entity: "announcements", query },
		scope: "admin",
	});

	return paginatedNoStoreResponse(data.items, data.total, data.page, data.limit, origin);
};

// ─── GET /api/admin/announcements/:id ────────────────────────────

export const getById = createGetByIdHandler(announcementConfig);
export const create = createCreateHandler(announcementConfig);
export const update = createUpdateHandler(announcementConfig);
export const remove = createRemoveHandler(announcementConfig);
export const batchDelete = createBatchDeleteHandler(announcementConfig);
