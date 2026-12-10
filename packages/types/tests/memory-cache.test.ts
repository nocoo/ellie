import {
	isMemoryCacheAction,
	isMemoryCacheFamilyId,
	MEMORY_CACHE_ACTIONS,
	MEMORY_CACHE_ADMIN_HEADER,
	MEMORY_CACHE_ERROR_CODES,
	MEMORY_CACHE_FAMILIES,
	MEMORY_CACHE_FAMILY_CAPACITY,
	MEMORY_CACHE_HTTP_STATUS,
	MEMORY_CACHE_INSTANCE_ID_MAX,
	MEMORY_CACHE_KEY_MAX,
	MEMORY_CACHE_MESSAGES,
	MEMORY_CACHE_NO_STORE,
	MEMORY_CACHE_PAYLOAD_LIMIT_BYTES,
	MEMORY_CACHE_TTL_MS,
	MEMORY_CACHE_WEB_PATH,
	memoryCacheError,
	memoryCacheErrorEnvelope,
	parseMemoryCacheMutation,
} from "@ellie/types";
import { describe, expect, it } from "vitest";

const M = MEMORY_CACHE_MESSAGES;

describe("memory cache invalidation contract", () => {
	it("freezes route, header, families, capacities, guards, and error envelopes", () => {
		expect(MEMORY_CACHE_WEB_PATH).toBe("/api/internal/memory-cache");
		expect(MEMORY_CACHE_ADMIN_HEADER).toBe("X-Ellie-Memory-Key");
		expect(MEMORY_CACHE_NO_STORE).toBe("no-store");
		expect(MEMORY_CACHE_FAMILIES).toEqual([
			"forum-summary",
			"home-display",
			"forum-list",
			"thread-detail",
			"forum-read",
		]);
		expect(MEMORY_CACHE_ACTIONS).toEqual(["clear", "flush"]);
		expect(MEMORY_CACHE_FAMILY_CAPACITY).toEqual({
			"forum-summary": 256,
			"home-display": 4,
			"forum-list": 128,
			"thread-detail": 100,
			"forum-read": 128,
		});
		expect(MEMORY_CACHE_PAYLOAD_LIMIT_BYTES).toBe(8 * 1024 * 1024);
		expect(MEMORY_CACHE_TTL_MS).toBe(300_000);
		expect(MEMORY_CACHE_INSTANCE_ID_MAX).toBe(128);
		expect(MEMORY_CACHE_KEY_MAX).toBe(256);
		expect(MEMORY_CACHE_HTTP_STATUS).toEqual({
			UNAUTHORIZED: 401,
			BAD_REQUEST: 400,
			INSTANCE_CONFLICT: 409,
			NOT_CONFIGURED: 503,
		});
		expect(MEMORY_CACHE_ERROR_CODES).toEqual([
			"UNAUTHORIZED",
			"BAD_REQUEST",
			"INSTANCE_CONFLICT",
			"NOT_CONFIGURED",
		]);

		for (const family of MEMORY_CACHE_FAMILIES) expect(isMemoryCacheFamilyId(family)).toBe(true);
		expect(isMemoryCacheFamilyId("views")).toBe(false);
		for (const action of MEMORY_CACHE_ACTIONS) expect(isMemoryCacheAction(action)).toBe(true);
		expect(isMemoryCacheAction("drop")).toBe(false);

		expect(memoryCacheError("UNAUTHORIZED", M.unauthorized)).toEqual({
			code: "UNAUTHORIZED",
			message: "Unauthorized",
		});
		expect(memoryCacheErrorEnvelope("NOT_CONFIGURED", M.notConfigured)).toEqual({
			error: { code: "NOT_CONFIGURED", message: M.notConfigured },
		});
	});
});

describe("parseMemoryCacheMutation", () => {
	const instanceId = "web-1";

	it.each([
		{ instanceId, action: "flush" },
		{ instanceId, action: "clear" },
		{ action: "clear" },
		{ action: "clear", family: "forum-read" },
		{ action: "clear", family: "forum-summary", key: "forum:9" },
		{ instanceId, action: "clear", family: "forum-read" },
		{ instanceId, action: "clear", family: "forum-summary", key: "forum:9" },
	])("accepts valid mutation %o", (payload) => {
		expect(parseMemoryCacheMutation(payload)).toEqual({ ok: true, value: payload });
	});

	it.each<[unknown, string]>([
		[null, M.invalidBody],
		[[], M.invalidBody],
		["flush", M.invalidBody],
		[Object.create(null), M.unknownAction],
		[{ action: "flush" }, M.invalidInstanceId],
		[{ instanceId, action: "flush", drop: true }, M.unknownField],
		[{ instanceId: "", action: "flush" }, M.invalidInstanceId],
		[{ instanceId: "bad id", action: "flush" }, M.invalidInstanceId],
		[{ instanceId: `a${"b".repeat(128)}`, action: "flush" }, M.invalidInstanceId],
		[Object.create({ inherited: true }), M.invalidBody],
		[{ instanceId, action: "drop" }, M.unknownAction],
		[{ instanceId, action: 1 }, M.unknownAction],
		[{ instanceId, action: "clear", family: "views" }, M.invalidFamily],
		[{ instanceId, action: "clear", family: 1 }, M.invalidFamily],
		[{ instanceId, action: "clear", key: 1 }, M.invalidKey],
		[{ instanceId, action: "clear", key: "" }, M.invalidKey],
		[{ instanceId, action: "clear", key: "a".repeat(257) }, M.invalidKey],
		[{ instanceId, action: "clear", key: "bad\nkey" }, M.invalidKey],
		[{ instanceId, action: "clear", key: "bad\u007fkey" }, M.invalidKey],
		[{ instanceId, action: "clear", key: "only-key" }, M.keyRequiresFamily],
		[{ instanceId, action: "flush", family: "forum-read" }, M.flushRejectsSelector],
		[{ instanceId, action: "flush", key: "forum:1" }, M.flushRejectsSelector],
	])("rejects invalid mutation %# with %s", (payload, message) => {
		expect(parseMemoryCacheMutation(payload)).toMatchObject({ error: { message } });
	});
});
