import { errorResponse } from "../middleware/error";
import { normalizeEmail } from "./email-verify";
import type { Env } from "./env";
import { parseBatchIds, parseIdFromPath } from "./parseId";
import { jsonNoStoreResponse, paginatedNoStoreResponse } from "./response";
import { loadUserMiniProfilesFromDb } from "./user-cache";

export const RECENT_TIME_INDEX_FLOOR = 1_704_067_200;

export interface FilterDef {
	param: string;
	column: string;
	type: "exact" | "prefix" | "email" | "username" | "like" | "positive" | "range" | "expr";
	scopeParams?: string[];
	nonempty?: boolean;
	parse?: "int" | "boolean" | "float";
	minParam?: string;
	maxParam?: string;
	rangeIndex?: string;
	rangeIndexMin?: number;
	/**
	 * `expr` only — SQL fragment emitted verbatim when raw is `true`/`1`.
	 * MUST be a self-contained boolean expression (wrap in parens if it
	 * contains OR / AND at the top level). Never parameterised; write only
	 * static SQL here.
	 */
	trueExpr?: string;
	falseExpr?: string;
}

export interface FieldDef {
	name: string;
	column: string;
	required?: boolean;
	default?: unknown;
	validate?: (value: unknown) => string | null;
}

type HookResult = Response | undefined;

export interface EntityConfig {
	table: string;
	entityName: string;
	auth: "admin" | "moderator";
	columns: string;
	mapper: (row: Record<string, unknown>) => unknown;
	filters?: FilterDef[];
	listSort?: string;
	allowedSorts?: Record<string, string>;
	listPaginated?: boolean;
	createFields?: FieldDef[];
	updateFields?: FieldDef[];
	canDelete?: boolean;
	batchDelete?: boolean;
	batchLimit?: number;
	notFoundCode?: string;

	/**
	 * Wrap the SELECT in a derived table so that WHERE/ORDER BY resolve column
	 * names against SELECT-list aliases rather than physical table columns.
	 *
	 * Enable when `columns` contains correlated subqueries whose aliases
	 * collide with physical column names (e.g. `(SELECT COUNT(*) …) AS threads`
	 * vs the cached `users.threads` column). Without wrapping, SQLite's WHERE
	 * binds to the physical column; with wrapping, the outer WHERE sees only
	 * the aliased output of the inner SELECT.
	 */
	useSubqueryWrapper?: boolean;

	/**
	 * Optional list-only enrichment hook. Runs *after* the page query
	 * (so it sees only the page's rows, never N×filter explosion) and
	 * *before* `mapper`. Use to attach virtual columns assembled from
	 * separate aggregate queries — e.g. per-user message / attachment
	 * counts on the admin user list. Must return rows of the same length
	 * and order as the input.
	 */
	enrichListRows?: (
		rows: Record<string, unknown>[],
		env: Env,
	) => Promise<Record<string, unknown>[]>;

	beforeCreate?: (
		data: Record<string, unknown>,
		env: Env,
		origin?: string,
		request?: Request,
	) => Promise<HookResult>;
	afterCreate?: (
		id: number,
		data: Record<string, unknown>,
		env: Env,
		origin?: string,
		request?: Request,
	) => Promise<void>;
	beforeUpdate?: (
		id: number,
		data: Record<string, unknown>,
		existing: Record<string, unknown>,
		env: Env,
		origin?: string,
		request?: Request,
	) => Promise<HookResult>;
	afterUpdate?: (
		id: number,
		data: Record<string, unknown>,
		existing: Record<string, unknown>,
		env: Env,
		origin?: string,
		request?: Request,
		body?: Record<string, unknown>,
	) => Promise<void>;
	beforeDelete?: (
		id: number,
		existing: Record<string, unknown>,
		env: Env,
		origin?: string,
		request?: Request,
	) => Promise<HookResult>;
	afterDelete?: (
		id: number,
		existing: Record<string, unknown>,
		env: Env,
		origin?: string,
		request?: Request,
	) => Promise<void>;
	afterBatchDelete?: (
		deletedRows: Record<string, unknown>[],
		env: Env,
		origin?: string,
		request?: Request,
	) => Promise<void>;
}

export function diffUpdateFields(
	fields: FieldDef[],
	body: Record<string, unknown>,
	existing: Record<string, unknown>,
	lengthFields?: Record<string, string>,
): Record<string, unknown> | null {
	const changedFields: string[] = [];
	const before: Record<string, unknown> = {};
	const after: Record<string, unknown> = {};
	const lengths: Record<string, number> = {};

	for (const { name, column } of fields) {
		if (!(name in body)) continue;
		const incoming = body[name];
		const current = existing[column];
		if (incoming === current) continue;
		changedFields.push(name);
		const prefix = lengthFields?.[name];
		if (prefix) {
			lengths[`${prefix}LengthBefore`] = typeof current === "string" ? current.length : 0;
			lengths[`${prefix}LengthAfter`] = typeof incoming === "string" ? incoming.length : 0;
		} else {
			before[name] = current ?? null;
			after[name] = incoming ?? null;
		}
	}

	if (changedFields.length === 0) return null;
	const details: Record<string, unknown> = { changedFields, ...lengths };
	if (Object.keys(before).length > 0) {
		details.before = before;
		details.after = after;
	}
	return details;
}

function getOrigin(request: Request): string | undefined {
	return request.headers.get("Origin") ?? undefined;
}

function parseRangeBound(raw: string, parse: FilterDef["parse"]): number | null {
	const n = parse === "float" ? Number.parseFloat(raw) : Number.parseInt(raw, 10);
	return Number.isFinite(n) ? n : null;
}

function applyRangeFilter(f: FilterDef, url: URL, conditions: string[], params: unknown[]): void {
	const minParam = f.minParam ?? `${f.param}Min`;
	const maxParam = f.maxParam ?? `${f.param}Max`;
	const rawMin = url.searchParams.get(minParam);
	const rawMax = url.searchParams.get(maxParam);
	if (rawMin !== null && rawMin !== "") {
		const lo = parseRangeBound(rawMin, f.parse);
		if (lo !== null) {
			conditions.push(`${f.column} >= ?`);
			params.push(lo);
		}
	}
	if (rawMax !== null && rawMax !== "") {
		const hi = parseRangeBound(rawMax, f.parse);
		if (hi !== null) {
			conditions.push(`${f.column} <= ?`);
			params.push(hi);
		}
	}
}

function applyFilter(f: FilterDef, raw: string, conditions: string[], params: unknown[]): void {
	if (f.type === "positive") {
		applyPositiveFilter(f, raw, conditions);
		return;
	}
	if (f.type === "expr") {
		applyExprFilter(f, raw, conditions);
		return;
	}
	if (f.parse === "int") {
		applyExactIntFilter(f, raw, conditions, params);
		return;
	}
	if (f.parse === "boolean") {
		applyBooleanFilter(f, raw, conditions);
		return;
	}
	if (f.type === "prefix") {
		conditions.push(`${f.column} LIKE ? ESCAPE '\\'`);
		params.push(`${raw.replace(/[%_\\]/g, "\\$&")}%`);
		return;
	}
	if (f.type === "email") {
		conditions.push(`${f.column} != '' AND ${f.column} = ?`);
		params.push(normalizeEmail(raw));
		return;
	}
	if (f.type === "username") {
		conditions.push(`${f.column} IN (SELECT id FROM users WHERE username = ? COLLATE NOCASE)`);
		params.push(raw);
		return;
	}
	if (f.nonempty) conditions.push(`${f.column} != ''`);
	if (f.type === "like") {
		conditions.push(`${f.column} LIKE ?`);
		params.push(`%${raw}%`);
		return;
	}
	conditions.push(`${f.column} = ?`);
	params.push(raw);
}

function applyPositiveFilter(f: FilterDef, raw: string, conditions: string[]): void {
	if (raw === "true" || raw === "1") conditions.push(`${f.column} > 0`);
	else if (raw === "false" || raw === "0") conditions.push(`${f.column} = 0`);
}

function applyExprFilter(f: FilterDef, raw: string, conditions: string[]): void {
	// `expr` fragments come from EntityConfig authors (never user input),
	// so we emit them verbatim without parameterisation. Raw values
	// outside {true|1|false|0} are ignored — matches `positive`.
	if ((raw === "true" || raw === "1") && f.trueExpr) conditions.push(f.trueExpr);
	else if ((raw === "false" || raw === "0") && f.falseExpr) conditions.push(f.falseExpr);
}

function applyExactIntFilter(
	f: FilterDef,
	raw: string,
	conditions: string[],
	params: unknown[],
): void {
	const num = Number.parseInt(raw, 10);
	if (Number.isNaN(num)) return;
	conditions.push(`${f.column} = ?`);
	params.push(num);
}

function applyBooleanFilter(f: FilterDef, raw: string, conditions: string[]): void {
	if (raw === "true" || raw === "1") conditions.push(`${f.column} = 1`);
	else if (raw === "false" || raw === "0") conditions.push(`${f.column} = 0`);
}

function buildWhereClause(
	filters: FilterDef[] | undefined,
	url: URL,
): { whereClause: string; params: unknown[] } {
	const conditions: string[] = [];
	const params: unknown[] = [];
	if (filters) {
		for (const f of filters) {
			if (f.type === "range") {
				applyRangeFilter(f, url, conditions, params);
				continue;
			}
			const raw = url.searchParams.get(f.param);
			if (raw === null || raw === "") continue;
			applyFilter(f, raw, conditions, params);
		}
	}
	return {
		whereClause: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "",
		params,
	};
}

async function parseJsonBody(
	request: Request,
	origin?: string,
): Promise<Record<string, unknown> | Response> {
	try {
		return (await request.json()) as Record<string, unknown>;
	} catch {
		return errorResponse("INVALID_BODY", 400, { message: "Invalid JSON body" }, origin);
	}
}

function validateAndCollectFields(
	fields: FieldDef[],
	body: Record<string, unknown>,
	mode: "create" | "update",
	origin?: string,
): { data: Record<string, unknown> } | Response {
	const data: Record<string, unknown> = {};
	for (const f of fields) {
		const value = body[f.name];
		if (
			mode === "create" &&
			f.required &&
			(value === undefined || value === null || value === "")
		) {
			return errorResponse("INVALID_BODY", 400, { message: `${f.name} is required` }, origin);
		}
		if (value !== undefined && value !== null) {
			if (f.validate) {
				const err = f.validate(value);
				if (err) return errorResponse("INVALID_BODY", 400, { message: err }, origin);
			}
			data[f.column] = value;
		} else if (mode === "create" && f.default !== undefined) {
			data[f.column] = f.default;
		}
	}
	if (mode === "update" && Object.keys(data).length === 0) {
		return errorResponse(
			"INVALID_BODY",
			400,
			{ message: "At least one field must be provided" },
			origin,
		);
	}
	return { data };
}

function fetchRow(env: Env, table: string, columns: string, id: number) {
	return env.DB.prepare(`SELECT ${columns} FROM ${table} WHERE id = ?`).bind(id).first();
}

function fetchRowFull(env: Env, table: string, id: number) {
	return env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first();
}

function parseAndValidateId(
	request: Request,
	entityName: string,
	origin?: string,
): number | Response {
	const id = parseIdFromPath(request);
	if (id === null) {
		return errorResponse(
			"INVALID_REQUEST",
			400,
			{ message: `Invalid ${entityName.toLowerCase()} ID` },
			origin,
		);
	}
	return id;
}

export interface AdminEntityList {
	items: unknown[];
	total: number;
	page: number;
	limit: number;
	paginated: boolean;
}

function normalizedFilterValue(filter: FilterDef, raw: string): string | undefined {
	if (filter.type === "email") return normalizeEmail(raw) || undefined;
	if (filter.type === "prefix" || filter.type === "username")
		return raw.trim().replace(/[A-Z]/g, (c) => c.toLowerCase()) || undefined;
	if (filter.type === "range" || filter.parse === "int" || filter.parse === "float") {
		const value = filter.parse === "float" ? Number.parseFloat(raw) : Number.parseInt(raw, 10);
		return Number.isFinite(value) ? String(value) : undefined;
	}
	if (filter.parse === "boolean" || filter.type === "positive" || filter.type === "expr") {
		if (raw === "true" || raw === "1") return "1";
		if (raw === "false" || raw === "0") return "0";
		return undefined;
	}
	return raw;
}

function adminFilterValues(filters: readonly FilterDef[], input: URLSearchParams) {
	const values: Record<string, string> = {};
	for (const filter of filters) {
		const names =
			filter.type === "range"
				? [filter.minParam ?? `${filter.param}Min`, filter.maxParam ?? `${filter.param}Max`]
				: [filter.param];
		for (const name of names) {
			const raw = input.get(name);
			if (raw === null || raw === "") continue;
			const value = normalizedFilterValue(filter, raw);
			if (value !== undefined) values[name] = value;
		}
	}
	return values;
}

function validateSearchScopes(config: EntityConfig, values: Record<string, string>) {
	for (const filter of config.filters ?? []) {
		if (!filter.scopeParams || !values[filter.param]) continue;
		const scoped = filter.scopeParams.some((param) => {
			const scope = config.filters?.find((f) => f.param === param);
			return scope?.type === "username"
				? !!values[param]
				: Number.isSafeInteger(Number(values[param])) && Number(values[param]) > 0;
		});
		const dated = config.filters?.some((f) => {
			if (!f.rangeIndex) return false;
			const min = Number(values[f.minParam ?? `${f.param}Min`]);
			const max = Number(values[f.maxParam ?? `${f.param}Max`] ?? Math.floor(Date.now() / 1000));
			return min > 0 && max >= min && max - min <= 90 * 86400;
		});
		if (!scoped && !dated) throw new RangeError("SEARCH_SCOPE_REQUIRED");
	}
}

export function adminListQuery(config: EntityConfig, input: URLSearchParams): string {
	const values: Record<string, string> = {};
	if (config.listPaginated !== false) {
		const page = Number.parseInt(input.get("page") ?? "1", 10);
		const rawLimit = Number.parseInt(input.get("limit") ?? "20", 10);
		if (!Number.isSafeInteger(page) || page < 1 || !Number.isFinite(rawLimit))
			throw new RangeError("Invalid pagination");
		values.page = String(page);
		values.limit = String(Math.min(Math.max(rawLimit, 1), 100));
	}
	const sort = input.get("sort");
	if (sort && Object.hasOwn(config.allowedSorts ?? {}, sort)) values.sort = sort;
	Object.assign(values, adminFilterValues(config.filters ?? [], input));
	validateSearchScopes(config, values);
	if (config.table === "announcements") {
		if (["true", "1"].includes(input.get("active") ?? "")) values.active = "1";
		const forumId = Number.parseInt(input.get("forumId") ?? "", 10);
		if (Number.isSafeInteger(forumId) && forumId > 0) values.forumId = String(forumId);
	}
	return new URLSearchParams(
		Object.entries(values).sort(([a], [b]) => a.localeCompare(b)),
	).toString();
}

function entityListSql(config: EntityConfig, query: string) {
	const url = new URL("https://cache.internal/");
	url.search = query;
	const { whereClause, params } = buildWhereClause(config.filters, url);
	const sortParam = url.searchParams.get("sort");
	const sort =
		sortParam && config.allowedSorts?.[sortParam]
			? config.allowedSorts[sortParam]
			: (config.listSort ?? "id DESC");
	const indexedRange = config.filters?.find((filter) => {
		if (!filter.rangeIndex || filter.type !== "range") return false;
		const rawMin = url.searchParams.get(filter.minParam ?? `${filter.param}Min`);
		const rawMax = url.searchParams.get(filter.maxParam ?? `${filter.param}Max`);
		const min = rawMin ? parseRangeBound(rawMin, filter.parse) : null;
		const max = rawMax ? parseRangeBound(rawMax, filter.parse) : Math.floor(Date.now() / 1000);
		const floor = filter.rangeIndexMin ?? 1;
		return min !== null && max !== null && min >= floor && max >= min && max - min <= 90 * 86400;
	});
	const effectiveWhere =
		indexedRange?.rangeIndexMin !== undefined
			? whereClause
				? `${whereClause} AND ${indexedRange.column} >= ${indexedRange.rangeIndexMin}`
				: `WHERE ${indexedRange.column} >= ${indexedRange.rangeIndexMin}`
			: whereClause;
	const from = config.useSubqueryWrapper
		? `(SELECT ${config.columns} FROM ${config.table}) AS _t`
		: `${config.table}${indexedRange ? ` INDEXED BY ${indexedRange.rangeIndex}` : ""}`;
	const select = config.useSubqueryWrapper ? "*" : config.columns;
	return { url, whereClause: effectiveWhere, params, from, select, sort };
}

export async function loadEntityCount(
	config: EntityConfig,
	env: Env,
	query: string,
): Promise<number> {
	const { from, whereClause, params } = entityListSql(config, query);
	const row = await env.DB.prepare(`SELECT COUNT(*) as total FROM ${from} ${whereClause}`)
		.bind(...params)
		.first<{ total: number }>();
	if (!row || !Number.isSafeInteger(row.total) || row.total < 0)
		throw new Error("Admin entity count could not be loaded");
	return row.total;
}

export async function loadEntityList(
	config: EntityConfig,
	env: Env,
	query: string,
): Promise<AdminEntityList> {
	const { url, whereClause, params, from, select, sort } = entityListSql(config, query);
	const page = Number(url.searchParams.get("page") ?? 1);
	const limit = Number(url.searchParams.get("limit") ?? 20);
	const paginated = config.listPaginated !== false;
	const [count, result] = await Promise.all([
		paginated ? loadEntityCount(config, env, query) : null,
		env.DB.prepare(
			`SELECT ${select} FROM ${from} ${whereClause} ORDER BY ${sort}${paginated ? " LIMIT ? OFFSET ?" : ""}`,
		)
			.bind(...params, ...(paginated ? [limit, (page - 1) * limit] : []))
			.all<Record<string, unknown>>(),
	]);
	if (!result.success) throw new Error("Admin entity list could not be loaded");
	const rows = config.enrichListRows
		? await config.enrichListRows(result.results, env)
		: result.results;
	return {
		items: await mapEntityRows(config, env, rows),
		total: paginated
			? Math.max(count ?? 0, rows.length ? (page - 1) * limit + rows.length : 0)
			: rows.length,
		page,
		limit,
		paginated,
	};
}

async function mapEntityRows(
	config: EntityConfig,
	env: Env,
	rows: Record<string, unknown>[],
): Promise<unknown[]> {
	if (!["forums", "threads", "posts"].includes(config.table))
		return rows.map((row) => config.mapper(row));
	const profiles = await loadUserMiniProfilesFromDb(
		env,
		rows.flatMap((row) => [Number(row.author_id), Number(row.last_poster_id)]),
	);
	return rows.map((row) =>
		config.mapper({
			...row,
			author_avatar_path: profiles.get(Number(row.author_id))?.avatarPath ?? "",
			last_poster_avatar_path: profiles.get(Number(row.last_poster_id))?.avatarPath ?? "",
		}),
	);
}

export async function loadEntityDetail(
	config: EntityConfig,
	env: Env,
	id: number,
): Promise<unknown> {
	const row = await fetchRow(env, config.table, config.columns, id);
	return row ? (await mapEntityRows(config, env, [row as Record<string, unknown>]))[0] : null;
}

export function createListHandler(config: EntityConfig) {
	return async (request: Request, env: Env): Promise<Response> => {
		const origin = getOrigin(request);
		let query: string;
		try {
			query = adminListQuery(config, new URL(request.url).searchParams);
		} catch (error) {
			const scopeRequired = error instanceof Error && error.message === "SEARCH_SCOPE_REQUIRED";
			return errorResponse(
				scopeRequired ? "SEARCH_SCOPE_REQUIRED" : "INVALID_REQUEST",
				400,
				scopeRequired ? undefined : { message: "Invalid page number" },
				origin,
			);
		}
		const data = await loadEntityList(config, env, query);
		return data.paginated
			? paginatedNoStoreResponse(data.items, data.total, data.page, data.limit, origin)
			: jsonNoStoreResponse(data.items, origin);
	};
}

export function createGetByIdHandler(config: EntityConfig) {
	return async (request: Request, env: Env): Promise<Response> => {
		const origin = getOrigin(request);
		const id = parseAndValidateId(request, config.entityName, origin);
		if (id instanceof Response) return id;
		const data = await loadEntityDetail(config, env, id);
		if (data === null)
			return errorResponse(config.notFoundCode ?? "NOT_FOUND", 404, undefined, origin);
		return jsonNoStoreResponse(data, origin);
	};
}

export function createCreateHandler(config: EntityConfig) {
	return async (request: Request, env: Env): Promise<Response> => {
		const origin = getOrigin(request);
		const fields = config.createFields;
		if (!fields)
			return errorResponse("INTERNAL_ERROR", 500, { message: "Create not configured" }, origin);

		const bodyResult = await parseJsonBody(request, origin);
		if (bodyResult instanceof Response) return bodyResult;

		const fieldResult = validateAndCollectFields(fields, bodyResult, "create", origin);
		if (fieldResult instanceof Response) return fieldResult;
		const { data } = fieldResult;

		if (config.beforeCreate) {
			const hookResult = await config.beforeCreate(data, env, origin, request);
			if (hookResult instanceof Response) return hookResult;
		}

		const columns = Object.keys(data);
		const result = await env.DB.prepare(
			`INSERT INTO ${config.table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
		)
			.bind(...Object.values(data))
			.run();

		if (!result.success) throw new Error("Entity creation was not confirmed");
		const changes = result.meta.changes ?? 0;
		const newId = result.meta.last_row_id;
		if (changes > 0 && config.afterCreate && newId) {
			await config.afterCreate(newId, data, env, origin, request);
		}

		const row = await fetchRow(env, config.table, config.columns, newId);
		return jsonNoStoreResponse(
			(await mapEntityRows(config, env, [row as Record<string, unknown>]))[0],
			origin,
			undefined,
			201,
		);
	};
}

async function applyEntityUpdate(
	env: Env,
	config: EntityConfig,
	id: number,
	data: Record<string, unknown>,
	existingRecord: Record<string, unknown>,
	origin?: string,
	request?: Request,
	body?: Record<string, unknown>,
): Promise<void> {
	const setClauses = Object.keys(data).map((col) => `${col} = ?`);
	const written = await env.DB.prepare(
		`UPDATE ${config.table} SET ${setClauses.join(", ")} WHERE id = ?`,
	)
		.bind(...Object.values(data), id)
		.run();
	if (!written.success) throw new Error("Entity update was not confirmed");

	const changes = written.meta.changes ?? 0;
	if (changes > 0 && config.afterUpdate) {
		await config.afterUpdate(id, data, existingRecord, env, origin, request, body);
	}
}

export function createUpdateHandler(config: EntityConfig) {
	return async (request: Request, env: Env): Promise<Response> => {
		const origin = getOrigin(request);
		const id = parseAndValidateId(request, config.entityName, origin);
		if (id instanceof Response) return id;
		if (!config.updateFields)
			return errorResponse("INTERNAL_ERROR", 500, { message: "Update not configured" }, origin);

		const bodyResult = await parseJsonBody(request, origin);
		if (bodyResult instanceof Response) return bodyResult;

		const existing = await fetchRowFull(env, config.table, id);
		if (!existing) return errorResponse(config.notFoundCode ?? "NOT_FOUND", 404, undefined, origin);

		const fieldResult = validateAndCollectFields(config.updateFields, bodyResult, "update", origin);
		if (fieldResult instanceof Response) return fieldResult;
		const { data } = fieldResult;

		if (config.beforeUpdate) {
			const hookResult = await config.beforeUpdate(
				id,
				data,
				existing as Record<string, unknown>,
				env,
				origin,
				request,
			);
			if (hookResult instanceof Response) return hookResult;
		}

		const existingRecord = existing as Record<string, unknown>;
		const hasRealChanges = Object.entries(data).some(([col, val]) => existingRecord[col] !== val);

		if (hasRealChanges) {
			await applyEntityUpdate(env, config, id, data, existingRecord, origin, request, bodyResult);
		}

		const row = await fetchRow(env, config.table, config.columns, id);
		return jsonNoStoreResponse(
			(await mapEntityRows(config, env, [row as Record<string, unknown>]))[0],
			origin,
		);
	};
}

export function createRemoveHandler(config: EntityConfig) {
	return async (request: Request, env: Env): Promise<Response> => {
		const origin = getOrigin(request);
		const id = parseAndValidateId(request, config.entityName, origin);
		if (id instanceof Response) return id;
		if (config.canDelete === false) {
			return errorResponse(
				"FORBIDDEN",
				403,
				{ message: "Delete not allowed for this entity" },
				origin,
			);
		}

		const existing = await fetchRowFull(env, config.table, id);
		if (!existing) return errorResponse(config.notFoundCode ?? "NOT_FOUND", 404, undefined, origin);

		if (config.beforeDelete) {
			const hookResult = await config.beforeDelete(
				id,
				existing as Record<string, unknown>,
				env,
				origin,
				request,
			);
			if (hookResult instanceof Response) return hookResult;
		}

		const written = await env.DB.prepare(`DELETE FROM ${config.table} WHERE id = ?`).bind(id).run();
		if (!written.success) throw new Error("Entity deletion was not confirmed");
		const changes = written.meta.changes ?? 0;
		if (changes > 0 && config.afterDelete) {
			await config.afterDelete(id, existing as Record<string, unknown>, env, origin, request);
		}

		return jsonNoStoreResponse({ deleted: changes > 0, id }, origin);
	};
}

export function createBatchDeleteHandler(config: EntityConfig) {
	const maxBatch = config.batchLimit ?? 100;

	return async (request: Request, env: Env): Promise<Response> => {
		const origin = getOrigin(request);
		const bodyResult = await parseJsonBody(request, origin);
		if (bodyResult instanceof Response) return bodyResult;

		const numericIds = parseBatchIds(bodyResult.ids, maxBatch, origin);
		if (numericIds instanceof Response) return numericIds;

		// Each id is independent — fan out the per-row delete pipeline so
		// large batches don't pay N round-trips of latency. Hooks (before/after
		// delete) are still invoked per row.
		const results = await Promise.all(
			numericIds.map(async (id) => {
				const existing = await fetchRowFull(env, config.table, id);
				if (!existing) return null;

				if (config.beforeDelete) {
					const hookResult = await config.beforeDelete(
						id,
						existing as Record<string, unknown>,
						env,
						origin,
						request,
					);
					if (hookResult instanceof Response) return null;
				}

				const written = await env.DB.prepare(`DELETE FROM ${config.table} WHERE id = ?`)
					.bind(id)
					.run();
				if (!written.success) throw new Error("Entity deletion was not confirmed");
				const changes = written.meta.changes ?? 0;
				if (changes > 0) {
					if (config.afterDelete)
						await config.afterDelete(id, existing as Record<string, unknown>, env, origin);
					return existing as Record<string, unknown>;
				}
				return null;
			}),
		);
		const deletedRows = results.filter((row): row is Record<string, unknown> => row !== null);
		const count = deletedRows.length;
		if (count > 0 && config.afterBatchDelete) {
			await config.afterBatchDelete(deletedRows, env, origin, request);
		}

		return jsonNoStoreResponse({ deleted: true, count }, origin);
	};
}
