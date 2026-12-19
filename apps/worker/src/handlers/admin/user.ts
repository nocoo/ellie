import type { User } from "@ellie/types";
import { invalidateUserCaches } from "../../lib/cache/invalidate";
import type { EntityConfig } from "../../lib/crud";
import {
	createListHandler,
	createUpdateHandler,
	loadEntityDetail,
	RECENT_TIME_INDEX_FLOOR,
} from "../../lib/crud";
import { confirmedBatch, confirmedRun } from "../../lib/d1-write";
import type { Env } from "../../lib/env";
import { toUser } from "../../lib/mappers";
import { parsePathSegment } from "../../lib/parseId";
import { jsonNoStoreResponse } from "../../lib/response";
import { errorResponse } from "../../middleware/error";
import { invalidateUserCachesForIds, loadNonPurgedUser } from "./user-destructive";

export { ban, nuke, purge, unban } from "./user-destructive";

// ─── Column list (never SELECT * — excludes password_hash, password_salt) ────

const USER_COLUMNS =
	"id, username, email, avatar_path, status, role, reg_date, last_login," +
	" threads, posts," +
	" credits, coins, signature, group_title, group_stars, group_color, custom_title," +
	" digest_posts," +
	" ol_time, gender, birth_year, birth_month, birth_day, reside_province, reside_city," +
	" graduate_school, bio, interest, qq, site, campus, last_activity, email_verified_at," +
	" email_normalized, email_changed_at, reg_ip, last_ip, purged_at, purged_by";

const userConfig: EntityConfig = {
	table: "users",
	entityName: "USER",
	auth: "admin",
	columns: USER_COLUMNS,
	mapper: toUser,
	notFoundCode: "USER_NOT_FOUND",

	filters: [
		{ param: "id", column: "id", type: "exact", parse: "int" },
		{ param: "username", column: "username", type: "prefix" },
		{ param: "email", column: "email_normalized", type: "email" },
		{ param: "status", column: "status", type: "exact", parse: "int" },
		{ param: "role", column: "role", type: "exact", parse: "int" },
		{ param: "regIp", column: "reg_ip", type: "exact", nonempty: true },
		{ param: "lastIp", column: "last_ip", type: "exact", nonempty: true },
		// Batch E: 高级过滤器 — inclusive numeric ranges (Batch A `range`
		// type). Default param naming `${param}Min`/`${param}Max` matches
		// the admin AdminFilters key convention (Batch B). Date columns
		// are stored as unix seconds; the UI converts local-day inputs
		// to 00:00:00 / 23:59:59 unix seconds (Batch B helpers) so
		// inclusive bounds line up.
		//
		// `0` survives both sides (worker `Number.isFinite` guard) — a
		// `lastLoginMin=0` filter selects users with `last_login >= 0`
		// (i.e. everyone, including never-logged-in `last_login = 0`),
		// and `creditsMin=0` selects everyone with non-negative credits.
		{
			param: "regDate",
			column: "reg_date",
			type: "range",
			rangeIndex: "idx_users_reg_date",
			rangeIndexMin: RECENT_TIME_INDEX_FLOOR,
		},
		{ param: "lastLogin", column: "last_login", type: "range" },
		{ param: "threads", column: "threads", type: "range" },
		{ param: "posts", column: "posts", type: "range" },
		{ param: "credits", column: "credits", type: "range" },
		{ param: "coins", column: "coins", type: "range" },
		{ param: "emailVerified", column: "email_verified_at", type: "positive" },
		{
			param: "hasAvatar",
			column: "",
			type: "expr",
			trueExpr: "(avatar_path != '')",
			falseExpr: "(avatar_path = '')",
		},
	],
	listSort: "id DESC",

	// #38 update fields
	//
	// Admin-side PATCH: gives operators full editing access to every editable
	// `users` column. Validation is intentionally **type-only** (string vs
	// number-integer) rather than format-bound — admins must be able to
	// repair legacy/inconsistent rows that the public-facing endpoints would
	// reject (long usernames, ASCII-only emails missing `@`, etc.). The
	// invariants we DO keep are:
	//   - `status` and `role` remain enums (visibility / cache buckets read
	//     these; a stray value would corrupt user:public viewer routing).
	//   - `username` non-empty + uniqueness pre-check (DB has UNIQUE; without
	//     this guard an operator typo becomes a 500).
	//   - `emailNormalized` non-empty uniqueness pre-check (matching the
	//     partial unique index `users_email_normalized_uniq` from migration
	//     0029 — `WHERE email_normalized != ''`).
	// Sensitive / lifecycle-only columns are NOT exposed:
	//   - `password_hash` / `password_salt` (never SELECTed; auth-only).
	//   - `purged_at` / `purged_by` (only the purge endpoint may write these
	//     to keep tombstones consistent with status=-99).
	updateFields: [
		{
			name: "username",
			column: "username",
			validate: (v) => {
				if (typeof v !== "string") return "username must be a string";
				if (v.trim().length === 0) return "username cannot be empty";
				return null;
			},
		},
		{
			name: "email",
			column: "email",
			validate: (v) => (typeof v === "string" ? null : "email must be a string"),
		},
		{
			name: "status",
			column: "status",
			validate: (v) => {
				if (typeof v !== "number") return "status must be a number";
				if (v !== 0 && v !== -1 && v !== -2) return "status must be 0, -1, or -2";
				return null;
			},
		},
		{
			name: "role",
			column: "role",
			validate: (v) => {
				if (typeof v !== "number") return "role must be a number";
				if (v < 0 || v > 3 || !Number.isInteger(v)) return "role must be 0, 1, 2, or 3";
				return null;
			},
		},
		...(
			[
				["credits", "credits"],
				["coins", "coins"],
				["threads", "threads"],
				["posts", "posts"],
				["digestPosts", "digest_posts"],
				["groupStars", "group_stars"],
				["olTime", "ol_time"],
				["lastActivity", "last_activity"],
				["regDate", "reg_date"],
				["lastLogin", "last_login"],
				["emailVerifiedAt", "email_verified_at"],
				["emailChangedAt", "email_changed_at"],
				["gender", "gender"],
				["birthYear", "birth_year"],
				["birthMonth", "birth_month"],
				["birthDay", "birth_day"],
			] as const
		).map(([name, column]) => ({
			name,
			column,
			validate: (v: unknown) => {
				if (typeof v !== "number") return `${name} must be a number`;
				if (!Number.isInteger(v)) return `${name} must be an integer`;
				return null;
			},
		})),
		// Plain string fields — type guard only. Admin must be able to set
		// any value (including empty) without format constraint.
		// Read-only / lifecycle-only fields — explicitly REJECTED if present
		// in the request body (rather than silently ignored as the CRUD
		// framework would otherwise do for unknown columns). This makes the
		// security contract observable: a hand-crafted PATCH body containing
		// `purgedAt` / `purgedBy` / `passwordHash` / `passwordSalt` (in any
		// camel/snake case) gets a 400 validation error instead of a 200 with
		// the field silently dropped. `purged_at`/`purged_by` may only be set
		// by the dedicated /purge endpoint (tombstone consistency); password
		// material is never PATCHable from the admin surface.
		...(
			[
				["purgedAt", "purged_at"],
				["purgedBy", "purged_by"],
				["passwordHash", "password_hash"],
				["passwordSalt", "password_salt"],
				["purged_at", "purged_at_alias"],
				["purged_by", "purged_by_alias"],
				["password_hash", "password_hash_alias"],
				["password_salt", "password_salt_alias"],
			] as const
		).map(([name, _column]) => ({
			name,
			// `column` is irrelevant here because validate always returns an
			// error before any UPDATE SQL is generated. Use a sentinel that
			// would never be a real column to make accidental write impossible.
			column: "__forbidden__",
			validate: (_v: unknown) => `${name} is read-only and cannot be set via PATCH`,
		})),
		...(
			[
				["signature", "signature"],
				["groupTitle", "group_title"],
				["groupColor", "group_color"],
				["customTitle", "custom_title"],
				["resideProvince", "reside_province"],
				["resideCity", "reside_city"],
				["graduateSchool", "graduate_school"],
				["bio", "bio"],
				["interest", "interest"],
				["qq", "qq"],
				["site", "site"],
				["campus", "campus"],
				["regIp", "reg_ip"],
				["lastIp", "last_ip"],
				["emailNormalized", "email_normalized"],
			] as const
		).map(([name, column]) => ({
			name,
			column,
			validate: (v: unknown) => (typeof v === "string" ? null : `${name} must be a string`),
		})),
	],

	// #38 beforeUpdate: ALREADY_PURGED guard + username/emailNormalized uniqueness.
	// D4-a: PATCH /api/admin/users/:id is the canonical attack surface for
	// hand-crafted writes (e.g. resurrecting a tombstone), so the guard sits
	// inside beforeUpdate where it cannot be bypassed by a future updateFields
	// expansion. ban/nuke/purge each repeat the check via existing-row query.
	beforeUpdate: async (id, data, existing, env, origin) => {
		const existingStatus = (existing as { status?: number }).status;
		if (existingStatus === -99) {
			return errorResponse("ALREADY_PURGED", 409, undefined, origin);
		}

		if (data.username !== undefined) {
			const existingRow = await env.DB.prepare(
				"SELECT id FROM users WHERE username = ? AND id != ?",
			)
				.bind(data.username, id)
				.first();
			if (existingRow) {
				return errorResponse("USERNAME_TAKEN", 409, undefined, origin);
			}
		}

		// Phase C (C1 precise): admin email writes can intentionally bypass the
		// partial UNIQUE index on `email_normalized`. The flow is:
		//
		//   - Admin PATCH includes `email` but NOT `emailNormalized` → we
		//     auto-set `email_normalized = ''`. The partial index from 0029
		//     (`WHERE email_normalized != ''`) ignores empty strings, so the
		//     raw `email` column may now collide with another user without
		//     constraint failure. This is the operator escape hatch for legacy
		//     / merged accounts where the same address is intentionally shared.
		//
		//   - Admin PATCH explicitly provides `emailNormalized` (any value) →
		//     we do NOT touch it. A non-empty value still goes through the
		//     uniqueness pre-check below and surfaces a clean 409 if taken;
		//     an explicit empty string is honoured as-is.
		//
		// Login / forgot-password do NOT key on `email_normalized` (login is
		// by username; the only readers of `email_normalized` are the email
		// verify/correct flows, which gate on `email_verified_at = 0` and
		// uniqueness — both safe with empty strings). So clearing it for
		// admin-managed rows is a localized escape hatch, not a global change.
		if (typeof data.email === "string" && !Object.hasOwn(data, "email_normalized")) {
			data.email_normalized = "";
		}

		if (typeof data.email_normalized === "string" && data.email_normalized !== "") {
			const existingRow = await env.DB.prepare(
				"SELECT id FROM users WHERE email_normalized = ? AND id != ?",
			)
				.bind(data.email_normalized, id)
				.first();
			if (existingRow) {
				return errorResponse("EMAIL_NORMALIZED_TAKEN", 409, undefined, origin);
			}
		}

		return undefined;
	},

	afterUpdate: async (id, data, _existing, env, _origin) => {
		const cacheFields = [
			"username",
			"email",
			"email_verified_at",
			"email_normalized",
			"email_changed_at",
			"last_login",
			"status",
			"role",
			"credits",
			"coins",
			"threads",
			"posts",
			"digest_posts",
			"ol_time",
			"last_activity",
			"reg_date",
			"group_title",
			"group_stars",
			"group_color",
			"custom_title",
			"signature",
			"gender",
			"birth_year",
			"birth_month",
			"birth_day",
			"reside_province",
			"reside_city",
			"graduate_school",
			"bio",
			"interest",
			"qq",
			"site",
			"campus",
			"reg_ip",
			"last_ip",
		];
		const needsInvalidation = cacheFields.some((field) => data[field] !== undefined);
		if (needsInvalidation) {
			await invalidateUserCaches(env, id);
		}
	},
};

// ─── D4-b: tombstone-aware ALREADY_PURGED helper for batch endpoints ────────
// Returns the subset of input ids that are tombstoned (status === -99). Empty
// array means "safe to proceed". Used by batchStatus / batchRole /
// batchRecalcCounters to refuse the whole batch instead of silently skipping
// — see D4 D0 v3 §2.

async function fetchTombstoneIds(env: Env, ids: number[]): Promise<number[]> {
	if (ids.length === 0) return [];
	const r = await env.DB.prepare(
		"SELECT id FROM users WHERE id IN (SELECT value FROM json_each(?)) AND status = -99",
	)
		.bind(JSON.stringify(ids))
		.all();
	if (!r.success) throw new Error("User tombstone query failed");
	return (r.results as { id: number }[]).map((row) => row.id);
}

export const list = createListHandler(userConfig);

export const getById = async (request: Request, env: Env): Promise<Response> => {
	const origin = request.headers.get("Origin") ?? undefined;
	const id = parsePathSegment(request, 0);
	if (id === null) {
		return errorResponse("INVALID_REQUEST", 400, { message: "Invalid user ID" }, origin);
	}

	const row = await loadEntityDetail(userConfig, env, id);
	if (!row) {
		return errorResponse("USER_NOT_FOUND", 404, undefined, origin);
	}
	return jsonNoStoreResponse(row, origin);
};

export const update = createUpdateHandler(userConfig);

const MAX_BATCH_FETCH = 100;

export const batchFetch = async (request: Request, env: Env): Promise<Response> => {
	const origin = request.headers.get("Origin") ?? undefined;
	const url = new URL(request.url);
	const raw = url.searchParams.get("ids");
	if (!raw) {
		return errorResponse("INVALID_REQUEST", 400, { message: "ids query param required" }, origin);
	}

	const ids = raw
		.split(",")
		.map((s) => Number.parseInt(s.trim(), 10))
		.filter((n) => Number.isSafeInteger(n) && n > 0);

	if (ids.length === 0) {
		return jsonNoStoreResponse([], origin);
	}
	if (ids.length > MAX_BATCH_FETCH) {
		return errorResponse(
			"BATCH_LIMIT_EXCEEDED",
			400,
			{ message: `Maximum ${MAX_BATCH_FETCH} IDs per request` },
			origin,
		);
	}

	const uniqueIds = [...new Set(ids)];
	const byId = new Map<number, User>();
	for (let offset = 0; offset < uniqueIds.length; offset += 100) {
		const chunk = uniqueIds.slice(offset, offset + 100);
		const result = await env.DB.prepare(
			`SELECT ${USER_COLUMNS} FROM users WHERE id IN (${chunk.map(() => "?").join(",")})`,
		)
			.bind(...chunk)
			.all<Record<string, unknown>>();
		if (!result.success) throw new Error("Admin users could not be loaded");
		for (const row of result.results) {
			const user = toUser(row);
			byId.set(user.id, user);
		}
	}
	const rows = uniqueIds.flatMap((id) => {
		const user = byId.get(id);
		return user ? [user] : [];
	});
	return jsonNoStoreResponse(rows, origin);
};

const MAX_BATCH_SIZE = 100;

function createBatchUserFieldHandler(
	field: "status" | "role",
	validValues: Set<number>,
	invalidMessage: string,
) {
	return async (request: Request, env: Env): Promise<Response> => {
		const origin = request.headers.get("Origin") ?? undefined;
		let body: Record<string, unknown>;
		try {
			body = (await request.json()) as Record<string, unknown>;
		} catch {
			return errorResponse("INVALID_BODY", 400, undefined, origin);
		}

		if (!Array.isArray(body.ids) || body.ids.length === 0) {
			return errorResponse(
				"INVALID_BODY",
				400,
				{ message: "ids must be a non-empty array" },
				origin,
			);
		}
		if (body.ids.length > MAX_BATCH_SIZE) {
			return errorResponse(
				"BATCH_LIMIT_EXCEEDED",
				400,
				{ message: `Maximum ${MAX_BATCH_SIZE} items per batch` },
				origin,
			);
		}
		const val = body[field];
		if (typeof val !== "number" || !validValues.has(val)) {
			return errorResponse("INVALID_BODY", 400, { message: invalidMessage }, origin);
		}

		const ids = body.ids.map((id) => Number(id)).filter((id) => !Number.isNaN(id));
		if (ids.length === 0) {
			return jsonNoStoreResponse({ updated: true, count: 0 }, origin);
		}

		const tombstoned = await fetchTombstoneIds(env, ids);
		if (tombstoned.length > 0) {
			return errorResponse("ALREADY_PURGED", 409, { tombstoneIds: tombstoned }, origin);
		}

		const written = await confirmedRun(
			env.DB.prepare(
				`UPDATE users SET ${field} = ? WHERE id IN (SELECT value FROM json_each(?))`,
			).bind(val, JSON.stringify(ids)),
		);
		if (written.meta.changes > 0) await invalidateUserCachesForIds(env, ids);

		return jsonNoStoreResponse({ updated: true, count: written.meta.changes }, origin);
	};
}

export const batchStatus = createBatchUserFieldHandler(
	"status",
	new Set([0, -1, -2]),
	"status must be 0, -1, or -2",
);

export const batchRole = createBatchUserFieldHandler(
	"role",
	new Set([0, 1, 2, 3]),
	"role must be 0, 1, 2, or 3",
);

export const recalcCounters = async (request: Request, env: Env): Promise<Response> => {
	const loaded = await loadNonPurgedUser<{ id: number; status: number }>(
		request,
		env,
		"id, status",
	);
	if (loaded instanceof Response) return loaded;
	const { origin, id } = loaded;

	const [threadsRow, postsRow, digestRow] = await Promise.all([
		env.DB.prepare("SELECT COUNT(*) as cnt FROM threads WHERE author_id = ?")
			.bind(id)
			.first<{ cnt: number }>(),
		env.DB.prepare("SELECT COUNT(*) as cnt FROM posts WHERE author_id = ?")
			.bind(id)
			.first<{ cnt: number }>(),
		env.DB.prepare("SELECT COUNT(*) as cnt FROM threads WHERE author_id = ? AND digest > 0")
			.bind(id)
			.first<{ cnt: number }>(),
	]);

	const threads = threadsRow?.cnt ?? 0;
	const posts = postsRow?.cnt ?? 0;
	const digestPosts = digestRow?.cnt ?? 0;

	const written = await confirmedRun(
		env.DB.prepare("UPDATE users SET threads = ?, posts = ?, digest_posts = ? WHERE id = ?").bind(
			threads,
			posts,
			digestPosts,
			id,
		),
	);

	if (written.meta.changes > 0) await invalidateUserCachesForIds(env, [id]);

	return jsonNoStoreResponse({ id, threads, posts, digestPosts }, origin);
};

const MAX_BATCH_RECALC = 1000;

export const batchRecalcCounters = async (request: Request, env: Env): Promise<Response> => {
	const origin = request.headers.get("Origin") ?? undefined;

	let body: Record<string, unknown> = {};
	try {
		const text = await request.text();
		if (text) body = JSON.parse(text) as Record<string, unknown>;
	} catch {
		return errorResponse("INVALID_BODY", 400, undefined, origin);
	}

	let userIds: number[];

	if (Array.isArray(body.ids) && body.ids.length > 0) {
		userIds = body.ids.map((id) => Number(id)).filter((id) => !Number.isNaN(id));
		if (userIds.length > MAX_BATCH_RECALC) {
			return errorResponse(
				"BATCH_LIMIT_EXCEEDED",
				400,
				{ message: `Maximum ${MAX_BATCH_RECALC} users per batch` },
				origin,
			);
		}
		const tombstoned = await fetchTombstoneIds(env, userIds);
		if (tombstoned.length > 0) {
			return errorResponse("ALREADY_PURGED", 409, { tombstoneIds: tombstoned }, origin);
		}
	} else {
		const result = await env.DB.prepare(
			`SELECT id FROM users WHERE status >= 0 LIMIT ${MAX_BATCH_RECALC}`,
		).all();
		if (!result.success) throw new Error("User counter snapshot failed");
		userIds = result.results.map((r) => (r as { id: number }).id);
	}

	if (userIds.length === 0) {
		return jsonNoStoreResponse({ updated: 0 }, origin);
	}

	// One statement keeps the whole update atomic and avoids a 1000-ID
	// parameter list or a 1000-statement transaction.
	const [written] = await confirmedBatch(env, [
		env.DB.prepare(
			`UPDATE users SET
				threads = (SELECT COUNT(*) FROM threads WHERE author_id = users.id),
				posts = (SELECT COUNT(*) FROM posts WHERE author_id = users.id),
				digest_posts = (SELECT COUNT(*) FROM threads WHERE author_id = users.id AND digest > 0)
				WHERE id IN (SELECT value FROM json_each(?))`,
		).bind(JSON.stringify(userIds)),
	]);

	// docs/20 §5: per-id user cache invalidation. Chunked
	// to avoid fan-out storms when called with the implicit "all active
	// users" path.
	if (written.meta.changes > 0) await invalidateUserCachesForIds(env, userIds);

	return jsonNoStoreResponse({ updated: written.meta.changes }, origin);
};

export const listStaff = async (request: Request, env: Env): Promise<Response> => {
	const origin = request.headers.get("Origin") ?? undefined;

	const result = await env.DB.prepare(
		`SELECT ${USER_COLUMNS} FROM users WHERE role > 0 ORDER BY role ASC, username ASC`,
	).all<Record<string, unknown>>();
	if (!result.success) throw new Error("Admin staff could not be loaded");
	return jsonNoStoreResponse(result.results.map(toUser), origin);
};
