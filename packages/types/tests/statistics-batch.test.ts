import {
	isStatisticsWriteStatus,
	observedAtInRange,
	parseStatisticsBatchRequest,
	parseStatisticsBatchResult,
	STATISTICS_BATCH_HTTP_STATUS,
	STATISTICS_BATCH_MAX_ACTIVITIES,
	STATISTICS_BATCH_MAX_VIEWS,
	STATISTICS_BATCH_MESSAGES,
	STATISTICS_BATCH_PATH,
	STATISTICS_OBSERVED_AT_FUTURE_SKEW_SECONDS,
	STATISTICS_OBSERVED_AT_MAX_AGE_SECONDS,
	STATISTICS_VIEW_INCREMENT_MAX,
	STATISTICS_WRITE_HEADER,
	statisticsBatchError,
	statisticsBatchErrorEnvelope,
} from "@ellie/types";
import { describe, expect, it } from "vitest";

const now = 1_700_000_000;
const M = STATISTICS_BATCH_MESSAGES;

const request = (overrides: Record<string, unknown> = {}) => ({
	views: [{ threadId: 4, increment: 1 }],
	activities: [{ userId: 9, observedAt: now }],
	...overrides,
});

describe("statistics batch contract", () => {
	it("freezes path, header, statuses, write statuses, and error envelopes", () => {
		expect(STATISTICS_BATCH_PATH).toBe("/api/internal/statistics/batch");
		expect(STATISTICS_WRITE_HEADER).toBe("X-Ellie-Statistics-Key");
		expect(STATISTICS_BATCH_HTTP_STATUS).toEqual({
			BAD_REQUEST: 400,
			UNAUTHORIZED: 401,
			METHOD_NOT_ALLOWED: 405,
			NOT_CONFIGURED: 503,
		});
		for (const status of ["confirmed", "rejected", "unconfirmed"]) {
			expect(isStatisticsWriteStatus(status)).toBe(true);
		}
		expect(isStatisticsWriteStatus("lost")).toBe(false);
		expect(statisticsBatchError("UNAUTHORIZED", M.unauthorized)).toEqual({
			code: "UNAUTHORIZED",
			message: "Unauthorized",
		});
		expect(statisticsBatchErrorEnvelope("NOT_CONFIGURED", M.notConfigured)).toEqual({
			error: { code: "NOT_CONFIGURED", message: M.notConfigured },
		});
	});
});

describe("parseStatisticsBatchRequest", () => {
	it("accepts a mixed batch, single-side batches, and null-prototype objects", () => {
		expect(parseStatisticsBatchRequest(request())).toEqual({
			ok: true,
			value: {
				views: [{ threadId: 4, increment: 1 }],
				activities: [{ userId: 9, observedAt: now }],
			},
		});
		expect(parseStatisticsBatchRequest(request({ activities: [] })).ok).toBe(true);
		expect(parseStatisticsBatchRequest(request({ views: [] })).ok).toBe(true);
		expect(parseStatisticsBatchRequest(Object.assign(Object.create(null), request())).ok).toBe(
			true,
		);
	});

	it.each<[unknown, string]>([
		[null, M.invalidBody],
		[[], M.invalidBody],
		[{ views: [] }, M.unknownField],
		[request({ extra: 1 }), M.unknownField],
		[request({ views: {} }), M.invalidViews],
		[request({ activities: {} }), M.invalidActivities],
		[{ views: [], activities: [] }, M.emptyBatch],
		[
			{
				views: Array.from({ length: STATISTICS_BATCH_MAX_VIEWS + 1 }, (_, i) => ({
					threadId: i + 1,
					increment: 1,
				})),
				activities: [],
			},
			M.invalidViews,
		],
		[
			{
				views: [],
				activities: Array.from({ length: STATISTICS_BATCH_MAX_ACTIVITIES + 1 }, (_, i) => ({
					userId: i + 1,
					observedAt: now,
				})),
			},
			M.invalidActivities,
		],
		[
			request({
				views: [
					{ threadId: 1, increment: 1 },
					{ threadId: 1, increment: 2 },
				],
			}),
			M.duplicateThread,
		],
		[
			request({
				activities: [
					{ userId: 3, observedAt: now },
					{ userId: 3, observedAt: now },
				],
			}),
			M.duplicateUser,
		],
		[request({ views: [{ increment: 1 }] }), M.invalidViews],
		[request({ views: [{ threadId: "1", increment: 1 }] }), M.invalidThreadId],
		[request({ views: [{ threadId: 0, increment: 1 }] }), M.invalidThreadId],
		[request({ views: [{ threadId: 1, increment: 1, extra: true }] }), M.invalidViews],
		[request({ views: [{ threadId: 1.5, increment: 1 }] }), M.invalidThreadId],
		[request({ views: [{ threadId: 1, increment: "1" }] }), M.invalidIncrement],
		[request({ views: [{ threadId: 1, increment: 0 }] }), M.invalidIncrement],
		[
			request({ views: [{ threadId: 1, increment: STATISTICS_VIEW_INCREMENT_MAX + 1 }] }),
			M.invalidIncrement,
		],
		[request({ activities: [{ observedAt: now }] }), M.invalidActivities],
		[request({ activities: [{ userId: "2", observedAt: now }] }), M.invalidUserId],
		[request({ activities: [{ userId: 0, observedAt: now }] }), M.invalidUserId],
		[request({ activities: [{ userId: 2, observedAt: "1" }] }), M.invalidObservedAt],
		[request({ activities: [{ userId: 2, observedAt: now, extra: true }] }), M.invalidActivities],
		[request({ activities: [{ userId: 2, observedAt: 1.2 }] }), M.invalidObservedAt],
	])("rejects invalid batch request %# with %s", (payload, message) => {
		expect(parseStatisticsBatchRequest(payload)).toMatchObject({ error: { message } });
	});
});

describe("observedAtInRange", () => {
	it.each([
		[now - STATISTICS_OBSERVED_AT_MAX_AGE_SECONDS, true],
		[now + STATISTICS_OBSERVED_AT_FUTURE_SKEW_SECONDS, true],
		[now - STATISTICS_OBSERVED_AT_MAX_AGE_SECONDS - 1, false],
		[now + STATISTICS_OBSERVED_AT_FUTURE_SKEW_SECONDS + 1, false],
	])("enforces inclusive skew window for %d -> %s", (observedAt, expected) => {
		expect(observedAtInRange(observedAt, now)).toBe(expected);
	});
});

describe("parseStatisticsBatchResult", () => {
	it("accepts explicit per-item accounting", () => {
		expect(
			parseStatisticsBatchResult({
				data: {
					views: [{ threadId: 4, increment: 1, status: "confirmed" }],
					activities: [{ userId: 9, observedAt: now, status: "rejected" }],
				},
			}),
		).toEqual({
			ok: true,
			value: {
				views: [{ threadId: 4, increment: 1, status: "confirmed" }],
				activities: [{ userId: 9, observedAt: now, status: "rejected" }],
			},
		});
	});

	it.each<unknown>([
		null,
		{ data: null },
		{ views: [] },
		{ data: { views: [] } },
		{ data: { views: {}, activities: [] } },
		{ data: { views: [{ threadId: 1, increment: 1 }], activities: [] } },
		{ data: { views: [{ threadId: 1, increment: 1, status: 1 }], activities: [] } },
		{ data: { views: [{ threadId: 1, increment: 1, status: "lost" }], activities: [] } },
		{ data: { views: [], activities: [{ userId: 1, observedAt: now }] } },
		{ data: { views: [], activities: [{ userId: 1, observedAt: now, status: 1 }] } },
		{ data: { views: [], activities: [{ userId: 1, observedAt: now, status: "maybe" }] } },
		{ data: { views: [{ threadId: 1, increment: 0, status: "confirmed" }], activities: [] } },
		{ data: { views: [{ threadId: 0, increment: 1, status: "confirmed" }], activities: [] } },
		{ data: { views: [], activities: [{ userId: 1, observedAt: 1.5, status: "unconfirmed" }] } },
		{ data: { views: [], activities: [{ userId: 0, observedAt: now, status: "confirmed" }] } },
	])("rejects invalid result envelope %#", (payload) => {
		expect(parseStatisticsBatchResult(payload)).toMatchObject({
			error: { message: M.invalidResult },
		});
	});
});
