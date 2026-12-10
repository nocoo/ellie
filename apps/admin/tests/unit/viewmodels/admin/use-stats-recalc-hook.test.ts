// @vitest-environment happy-dom

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	isSnapshot,
	type StatsJobKind,
	type StatsJobSnapshot,
} from "@/viewmodels/admin/stats-recalc";
import {
	type ParsedResponse,
	parseRecalcResponse,
	shouldAutoAdvance,
	useStatsRecalc,
} from "@/viewmodels/admin/use-stats-recalc";

function snap(overrides: Partial<StatsJobSnapshot> = {}): StatsJobSnapshot {
	return {
		v: 1,
		kind: "forums",
		status: "running",
		cursor: 0,
		processed: 0,
		total: 100,
		updated: 0,
		lastBatchUpdated: 0,
		batchSize: 1000,
		startedAt: 1_700_000_000_000,
		lastTickAt: 1_700_000_000_000,
		finishedAt: null,
		leaseUntil: null,
		error: null,
		params: {},
		...overrides,
	};
}

function mockResponse(body: unknown, status = 200) {
	return {
		ok: status >= 200 && status < 300,
		status,
		statusText: status === 500 ? "Internal" : "OK",
		json: async () => body,
	} as Response;
}

const mockOk = (snapshot: StatsJobSnapshot | null) =>
	mockResponse({ data: snapshot, meta: { timestamp: 0, requestId: "test-req" } });

const errRes = (
	status: number,
	code: string,
	details?: Record<string, unknown>,
	message?: string,
) =>
	mockResponse(
		{ error: { code, ...(details ? { details } : {}), ...(message ? { message } : {}) } },
		status,
	);

const mockNonJson = (status = 500) =>
	({
		ok: false,
		status,
		statusText: "Bad Gateway",
		json: async () => {
			throw new Error("bad json");
		},
	}) as unknown as Response;

let fetchMock: ReturnType<typeof vi.fn>;

async function mount(kind: StatsJobKind = "forums", pollIntervalMs = 999_999, autoAdvance = false) {
	const hook = renderHook(() => useStatsRecalc({ kind, pollIntervalMs, autoAdvance }));
	await waitFor(() => expect(hook.result.current.state.loading).toBe(false));
	return hook;
}

beforeEach(() => {
	fetchMock = vi.fn();
	global.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("parseRecalcResponse", () => {
	const running = snap({ status: "running", processed: 10 });
	const failed = snap({ status: "failed", error: "boom" });

	type ParseCase = [
		string,
		() => Response,
		ParsedResponse["kind"],
		{ snap?: StatsJobSnapshot | null; msg?: string; msgHas?: string[] }?,
	];

	it.each<ParseCase>([
		["2xx enveloped snapshot", () => mockOk(snap()), "snapshot", { snap: snap() }],
		["2xx data:null", () => mockOk(null), "empty"],
		[
			"2xx cross-kind snapshot -> hard",
			() => mockOk(snap({ kind: "users" })),
			"hard",
			{ snap: null, msgHas: ["forums", "users"] },
		],
		["2xx missing data -> hard", () => mockResponse({ meta: {} }), "hard", { snap: null }],
		[
			"2xx wrong data shape -> hard",
			() => mockResponse({ data: { not: "snap" } }),
			"hard",
			{ snap: null },
		],
		[
			"2xx legacy {data:{updated}} -> hard",
			() => mockResponse({ data: { updated: 178 } }),
			"hard",
			{ snap: null },
		],
		["2xx primitive body -> hard", () => mockResponse(null), "hard", { snap: null }],
		[
			"409 CONCURRENT_TICK -> soft",
			() => errRes(409, "CONCURRENT_TICK", { payload: running }),
			"soft",
			{ snap: running },
		],
		[
			"409 CONCURRENT_TICK cross-kind -> soft drops payload",
			() => errRes(409, "CONCURRENT_TICK", { payload: snap({ kind: "users" }) }),
			"soft",
			{ snap: null },
		],
		[
			"409 RUNNING_JOB_EXISTS -> soft",
			() => errRes(409, "RUNNING_JOB_EXISTS", { payload: snap() }),
			"soft",
			{ snap: snap() },
		],
		[
			"500 RECALC_FAILED -> hard with payload",
			() => errRes(500, "RECALC_FAILED", { payload: failed, error: "boom" }),
			"hard",
			{ snap: failed, msg: "boom" },
		],
		[
			"500 RECALC_FAILED cross-kind -> hard drops payload",
			() => errRes(500, "RECALC_FAILED", { payload: snap({ kind: "threads" }), error: "boom" }),
			"hard",
			{ snap: null },
		],
		["502 non-JSON -> hard", () => mockNonJson(502), "hard", { snap: null }],
		[
			"400 error.message fallback",
			() => errRes(400, "WHATEVER", undefined, "fallback message"),
			"hard",
			{ msg: "fallback message" },
		],
		["400 error.code fallback", () => errRes(400, "WEIRD"), "hard", { msg: "WEIRD" }],
		["418 HTTP status fallback", () => mockResponse({}, 418), "hard", { msg: "HTTP 418" }],
	])("%s", async (_name, mkRes, kind, check) => {
		const out = await parseRecalcResponse(mkRes(), "forums");
		expect(out.kind).toBe(kind);
		if (check?.snap !== undefined && "snapshot" in out) expect(out.snapshot).toEqual(check.snap);
		if (check?.msg !== undefined && out.kind === "hard") expect(out.message).toBe(check.msg);
		if (check?.msgHas && out.kind === "hard") {
			for (const part of check.msgHas) expect(out.message).toContain(part);
		}
	});
});

describe("shouldAutoAdvance", () => {
	it.each([
		["autoAdvance off", snap(), false, false, false],
		["posting", snap(), true, true, false],
		["null snapshot", null, false, true, false],
		["status done", snap({ status: "done" }), false, true, false],
		["running + idle + autoAdvance", snap({ status: "running" }), false, true, true],
	])("%s -> %s", (_name, snapshot, isPosting, autoAdvance, expected) => {
		expect(shouldAutoAdvance(snapshot, isPosting, autoAdvance)).toBe(expected);
	});
});

describe("useStatsRecalc — lifecycle", () => {
	it("fetches initial snapshot on mount, handles data:null, and surfaces network throws", async () => {
		const done = snap({ status: "done" });
		fetchMock.mockResolvedValueOnce(mockOk(done));
		const { result: r1 } = await mount("forums");
		expect(r1.current.state.snapshot).toEqual(done);
		expect(r1.current.state.error).toBe(null);
		expect(fetchMock).toHaveBeenCalledWith(
			"/api/admin/statistics/job/forums",
			expect.objectContaining({ method: "GET" }),
		);

		fetchMock.mockResolvedValueOnce(mockOk(null));
		const { result: r2 } = await mount("post-forums");
		expect(r2.current.state.snapshot).toBe(null);
		expect(r2.current.state.error).toBe(null);

		fetchMock.mockRejectedValueOnce(new Error("offline"));
		const { result: r3 } = await mount("forums");
		expect(r3.current.state.error).toBe("offline");
	});

	type ActionCase = [
		string,
		StatsJobKind,
		StatsJobSnapshot | null,
		StatsJobSnapshot,
		"start" | "reset" | "refresh",
		string,
		Record<string, unknown>,
	];

	it.each<ActionCase>([
		[
			"start() POSTs without body",
			"users",
			null,
			snap({ kind: "users", status: "running" }),
			"start",
			"/api/admin/statistics/recalc-users",
			{ method: "POST", body: undefined },
		],
		[
			"reset() POSTs {reset:true}",
			"threads",
			snap({ kind: "threads", status: "done" }),
			snap({ kind: "threads", status: "running", processed: 0 }),
			"reset",
			"/api/admin/statistics/recalc-threads",
			{ method: "POST", body: JSON.stringify({ reset: true }) },
		],
		[
			"refresh() GETs without posting",
			"forums",
			snap({ status: "done" }),
			snap({ status: "done", lastTickAt: 1_700_000_999_999 }),
			"refresh",
			"/api/admin/statistics/job/forums",
			{ method: "GET" },
		],
	])("%s", async (_name, kind, initial, next, action, url, init) => {
		fetchMock.mockResolvedValueOnce(mockOk(initial)).mockResolvedValueOnce(mockOk(next));
		const { result } = await mount(kind);
		await act(async () => {
			await result.current.actions[action]();
		});
		expect(fetchMock).toHaveBeenNthCalledWith(2, url, expect.objectContaining(init));
		expect(result.current.state.snapshot).toEqual(next);
	});

	type AdvanceCase = [
		string,
		StatsJobKind,
		StatsJobSnapshot | null,
		() => Promise<Response>,
		{ err?: string | null; errHas?: string; processed?: number; snap?: null; status?: string },
	];

	it.each<AdvanceCase>([
		[
			"409 CONCURRENT_TICK soft conflict",
			"forums",
			snap({ status: "running", processed: 100 }),
			() =>
				Promise.resolve(
					errRes(409, "CONCURRENT_TICK", { payload: snap({ status: "running", processed: 250 }) }),
				),
			{ err: null, processed: 250 },
		],
		[
			"cross-kind 2xx drops payload",
			"users",
			null,
			() => Promise.resolve(mockOk(snap({ kind: "forums" }))),
			{ errHas: "kind", snap: null },
		],
		[
			"500 RECALC_FAILED keeps failed snapshot",
			"forums",
			snap({ status: "running" }),
			() =>
				Promise.resolve(
					errRes(500, "RECALC_FAILED", {
						payload: snap({ status: "failed", error: "boom" }),
						error: "boom",
					}),
				),
			{ err: "boom", status: "failed" },
		],
		[
			"network throw on POST",
			"forums",
			snap({ status: "running" }),
			() => Promise.reject(new Error("post failed")),
			{ err: "post failed" },
		],
	])("advance(): %s", async (_name, kind, initial, second, check) => {
		fetchMock.mockResolvedValueOnce(mockOk(initial)).mockImplementationOnce(second);
		const { result } = await mount(kind);
		await act(async () => {
			await result.current.actions.advance();
		});
		if (check.err !== undefined) expect(result.current.state.error).toBe(check.err);
		if (check.errHas) expect(result.current.state.error).toContain(check.errHas);
		if (check.processed !== undefined)
			expect(result.current.state.snapshot?.processed).toBe(check.processed);
		if (check.snap === null) expect(result.current.state.snapshot).toBe(null);
		if (check.status) expect(result.current.state.snapshot?.status).toBe(check.status);
	});

	it("guards against a second POST while one is in flight", async () => {
		let resolveFetch: (v: Response) => void = () => {};
		const slow = new Promise<Response>((r) => {
			resolveFetch = r;
		});
		fetchMock.mockResolvedValueOnce(mockOk(snap({ status: "running" }))).mockReturnValueOnce(slow);

		const { result } = await mount("forums");
		let p1!: Promise<void>;
		let p2!: Promise<void>;
		await act(async () => {
			p1 = result.current.actions.advance();
			p2 = result.current.actions.advance();
		});
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(result.current.state.isPosting).toBe(true);

		await act(async () => {
			resolveFetch(mockOk(snap({ status: "running", processed: 1 })));
			await Promise.all([p1, p2]);
		});
		expect(result.current.state.isPosting).toBe(false);
		expect(result.current.state.snapshot?.processed).toBe(1);
	});

	it("auto-advances on the polling tick while running", async () => {
		fetchMock
			.mockResolvedValueOnce(mockOk(snap({ status: "running", processed: 0 })))
			.mockResolvedValueOnce(mockOk(snap({ status: "running", processed: 100 })))
			.mockResolvedValueOnce(mockOk(snap({ status: "done", processed: 200 })));

		const { result } = renderHook(() =>
			useStatsRecalc({ kind: "forums", pollIntervalMs: 20, autoAdvance: true }),
		);
		await waitFor(() => expect(result.current.state.snapshot?.status).toBe("done"));
		expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(3);
	});

	it("exports ParsedResponse and isSnapshot for downstream consumers", () => {
		const x: ParsedResponse = { kind: "soft", snapshot: null };
		expect(x.kind).toBe("soft");
		expect(isSnapshot(snap())).toBe(true);
	});
});
