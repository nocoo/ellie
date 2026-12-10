import { isPlainObject } from "./validate";

export const MEMORY_CACHE_WEB_PATH = "/api/internal/memory-cache";
export const MEMORY_CACHE_ADMIN_HEADER = "X-Ellie-Memory-Key";
export const MEMORY_CACHE_NO_STORE = "no-store";

export const MEMORY_CACHE_FAMILIES = [
	"forum-summary",
	"home-display",
	"forum-list",
	"thread-detail",
	"forum-read",
] as const;
export type MemoryCacheFamilyId = (typeof MEMORY_CACHE_FAMILIES)[number];

export const MEMORY_CACHE_ACTIONS = ["clear", "flush"] as const;
export type MemoryCacheAction = (typeof MEMORY_CACHE_ACTIONS)[number];

export const MEMORY_CACHE_FAMILY_CAPACITY: Record<MemoryCacheFamilyId, number> = {
	"home-display": 4,
	"forum-summary": 256,
	"forum-list": 128,
	"thread-detail": 100,
	"forum-read": 128,
};

export const MEMORY_CACHE_PAYLOAD_LIMIT_BYTES = 8 * 1024 * 1024;
export const MEMORY_CACHE_TTL_MS = 5 * 60 * 1000;
export const MEMORY_CACHE_INSTANCE_ID_MAX = 128;
export const MEMORY_CACHE_KEY_MAX = 256;

export const MEMORY_CACHE_ERROR_CODES = [
	"UNAUTHORIZED",
	"BAD_REQUEST",
	"INSTANCE_CONFLICT",
	"NOT_CONFIGURED",
] as const;
export type MemoryCacheErrorCode = (typeof MEMORY_CACHE_ERROR_CODES)[number];

export const MEMORY_CACHE_HTTP_STATUS: Record<MemoryCacheErrorCode, number> = {
	UNAUTHORIZED: 401,
	BAD_REQUEST: 400,
	INSTANCE_CONFLICT: 409,
	NOT_CONFIGURED: 503,
};

export const MEMORY_CACHE_MESSAGES = {
	unauthorized: "Unauthorized",
	notConfigured: "Memory cache management is not configured",
	instanceConflict: "Memory cache instance changed",
	invalidFamily: "Unknown memory cache family",
	invalidBody: "Invalid request body",
	unknownField: "Unknown field",
	unknownAction: "Unknown action",
	invalidInstanceId: "Invalid instanceId",
	flushRejectsSelector: "Flush does not accept family or key",
	keyRequiresFamily: "Clear key requires family",
	invalidKey: "Invalid key",
} as const;

const MUTATION_KEYS = new Set(["instanceId", "action", "family", "key"]);
const INSTANCE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

export type MemoryCacheMutation =
	| { instanceId: string; action: "flush" }
	| { instanceId?: string; action: "clear" }
	| { instanceId?: string; action: "clear"; family: MemoryCacheFamilyId }
	| { instanceId?: string; action: "clear"; family: MemoryCacheFamilyId; key: string };

export interface MemoryCacheError {
	code: MemoryCacheErrorCode;
	message: string;
}

export interface MemoryCacheDataEnvelope<T> {
	data: T;
}

export interface MemoryCacheErrorEnvelope {
	error: MemoryCacheError;
}

export type MemoryCacheMutationResponse = MemoryCacheDataEnvelope<{ ok: true }>;

export type MemoryCacheParseResult<T> =
	| { ok: true; value: T }
	| { ok: false; error: MemoryCacheError };

export function isMemoryCacheFamilyId(value: string): value is MemoryCacheFamilyId {
	return (MEMORY_CACHE_FAMILIES as readonly string[]).includes(value);
}

export function isMemoryCacheAction(value: string): value is MemoryCacheAction {
	return (MEMORY_CACHE_ACTIONS as readonly string[]).includes(value);
}

export function memoryCacheError(code: MemoryCacheErrorCode, message: string): MemoryCacheError {
	return { code, message };
}

export function memoryCacheErrorEnvelope(
	code: MemoryCacheErrorCode,
	message: string,
): MemoryCacheErrorEnvelope {
	return { error: memoryCacheError(code, message) };
}

export function parseMemoryCacheMutation(
	body: unknown,
): MemoryCacheParseResult<MemoryCacheMutation> {
	if (!isPlainObject(body)) return fail("BAD_REQUEST", MEMORY_CACHE_MESSAGES.invalidBody);
	for (const key of Object.keys(body)) {
		if (!MUTATION_KEYS.has(key)) return fail("BAD_REQUEST", MEMORY_CACHE_MESSAGES.unknownField);
	}

	const action = body.action;
	if (typeof action !== "string" || !isMemoryCacheAction(action)) {
		return fail("BAD_REQUEST", MEMORY_CACHE_MESSAGES.unknownAction);
	}
	const rawInstanceId = body.instanceId;
	let instanceId: string | undefined;
	if (rawInstanceId !== undefined) {
		if (typeof rawInstanceId !== "string" || !INSTANCE_ID.test(rawInstanceId)) {
			return fail("BAD_REQUEST", MEMORY_CACHE_MESSAGES.invalidInstanceId);
		}
		instanceId = rawInstanceId;
	} else if (action === "flush") {
		return fail("BAD_REQUEST", MEMORY_CACHE_MESSAGES.invalidInstanceId);
	}

	const familyResult = optionalFamily(body.family);
	if (!familyResult.ok) return familyResult;
	const keyResult = optionalKey(body.key);
	if (!keyResult.ok) return keyResult;

	if (action === "flush") {
		if (familyResult.value !== undefined || keyResult.value !== undefined) {
			return fail("BAD_REQUEST", MEMORY_CACHE_MESSAGES.flushRejectsSelector);
		}
		return { ok: true, value: { instanceId: instanceId as string, action: "flush" } };
	}
	if (keyResult.value !== undefined && familyResult.value === undefined) {
		return fail("BAD_REQUEST", MEMORY_CACHE_MESSAGES.keyRequiresFamily);
	}
	const base =
		instanceId !== undefined
			? { instanceId, action: "clear" as const }
			: { action: "clear" as const };
	if (familyResult.value === undefined) {
		return { ok: true, value: base };
	}
	if (keyResult.value === undefined) {
		return { ok: true, value: { ...base, family: familyResult.value } };
	}
	return {
		ok: true,
		value: {
			...base,
			family: familyResult.value,
			key: keyResult.value,
		},
	};
}

function fail(code: MemoryCacheErrorCode, message: string): { ok: false; error: MemoryCacheError } {
	return { ok: false, error: memoryCacheError(code, message) };
}

function optionalFamily(value: unknown): MemoryCacheParseResult<MemoryCacheFamilyId | undefined> {
	if (value === undefined) return { ok: true, value: undefined };
	if (typeof value !== "string" || !isMemoryCacheFamilyId(value)) {
		return fail("BAD_REQUEST", MEMORY_CACHE_MESSAGES.invalidFamily);
	}
	return { ok: true, value };
}

function optionalKey(value: unknown): MemoryCacheParseResult<string | undefined> {
	if (value === undefined) return { ok: true, value: undefined };
	if (typeof value !== "string" || value.length === 0 || value.length > MEMORY_CACHE_KEY_MAX) {
		return fail("BAD_REQUEST", MEMORY_CACHE_MESSAGES.invalidKey);
	}
	for (let i = 0; i < value.length; i += 1) {
		const code = value.charCodeAt(i);
		if (code <= 0x1f || code === 0x7f) return fail("BAD_REQUEST", MEMORY_CACHE_MESSAGES.invalidKey);
	}
	return { ok: true, value };
}
