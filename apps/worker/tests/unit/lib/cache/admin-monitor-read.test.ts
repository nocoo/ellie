import { describe, expect, it, vi } from "vitest";
import { overview } from "../../../../src/handlers/admin/kv";
import {
	captureMonitorSnapshot,
	loadMonitorOverview,
	MONITOR_SNAPSHOT_KEY,
	readMonitorSnapshot,
} from "../../../../src/lib/cache/admin-monitor-read";
import { createAdminRequest, createMockDb, createMockKV, makeEnv } from "../../../helpers";

describe("monitor overview source read", () => {
	it("finishes a capture within the origin deadline with bounded KV concurrency", async () => {
		vi.useFakeTimers();
		try {
			const { KV_REGISTRY } = await import("../../../../src/lib/cache/kv-registry");
			const kv = createMockKV();
			const list = kv.list.getMockImplementation();
			if (!list) throw new Error("Missing KV list test implementation");
			let active = 0;
			let peak = 0;
			let started!: () => void;
			const firstList = new Promise<void>((resolve) => {
				started = resolve;
			});
			kv.list.mockImplementation(async (options) => {
				active++;
				peak = Math.max(peak, active);
				started();
				try {
					await new Promise((resolve) => setTimeout(resolve, 300));
					return await list(options);
				} finally {
					active--;
				}
			});
			const env = makeEnv({ KV: kv, DB: createMockDb().db });
			const beginning = Date.now();
			const result = captureMonitorSnapshot(env).then(
				(data) => ({ data, error: null, elapsed: Date.now() - beginning }),
				(error) => ({ data: null, error, elapsed: Date.now() - beginning }),
			);
			await firstList;
			await vi.runAllTimersAsync();
			const cold = await result;
			expect(cold.error).toBeNull();
			expect(cold.elapsed).toBeLessThan(10_000);
			expect(peak).toBeGreaterThan(1);
			expect(peak).toBeLessThanOrEqual(4);
			expect(active).toBe(0);
			expect(cold.data?.families.map((row) => row.family)).toEqual(
				KV_REGISTRY.map((spec) => spec.family),
			);
			expect(kv.list).toHaveBeenCalledTimes(KV_REGISTRY.length);
			expect(env.DB.prepare).not.toHaveBeenCalled();
			expect(kv.put).toHaveBeenCalledOnce();
			expect(kv.put.mock.calls[0][0]).toBe(MONITOR_SNAPSHOT_KEY);
			const listed = kv.list.mock.calls.length;
			expect(await readMonitorSnapshot(env)).toEqual(cold.data);
			expect(kv.list).toHaveBeenCalledTimes(listed);
			expect(kv.put).toHaveBeenCalledOnce();
		} finally {
			await vi.runAllTimersAsync();
			vi.useRealTimers();
		}
	});

	it("bounds exact-key scans across empty incomplete pages without reporting an observed zero", async () => {
		const kv = createMockKV();
		const list = kv.list.getMockImplementation();
		if (!list) throw new Error("Missing KV list test implementation");
		let pages = 0;
		kv.list.mockImplementation(async (options) => {
			if (options?.prefix !== "settings:all") return list(options);
			pages++;
			if (pages > 4) throw new Error("Exact-key pagination exceeded its request budget");
			return { keys: [], list_complete: false, cursor: `deleted-page-${pages}` };
		});
		const data = await loadMonitorOverview(makeEnv({ KV: kv }));
		expect(data.families.find((row) => row.family === "settings:all")).toMatchObject({
			count: 0,
			countKind: "unknown",
			truncated: true,
			footprint: { kind: "unknown", bytes: null },
		});
		expect(pages).toBeLessThanOrEqual(4);
		expect(kv.get).not.toHaveBeenCalled();
		expect(kv.put).not.toHaveBeenCalled();
	});

	it("follows an empty KV page to find the exact singleton within the scan budget", async () => {
		const kv = createMockKV();
		const list = kv.list.getMockImplementation();
		if (!list) throw new Error("Missing KV list test implementation");
		kv.list.mockImplementation(async (options) => {
			if (options?.prefix !== "settings:all") return list(options);
			if (!options.cursor) return { keys: [], list_complete: false, cursor: "after-deleted" };
			expect(options.cursor).toBe("after-deleted");
			return {
				keys: [{ name: "settings:all", expiration: undefined, metadata: undefined }],
				list_complete: true,
				cursor: "",
			};
		});
		const data = await loadMonitorOverview(makeEnv({ KV: kv }));
		expect(data.families.find((row) => row.family === "settings:all")).toMatchObject({
			count: 1,
			countKind: "observed",
			truncated: false,
		});
	});

	it("does not cache a successful-looking overview when a family listing fails", async () => {
		const kv = createMockKV();
		const list = kv.list.getMockImplementation();
		if (!list) throw new Error("Missing KV list test implementation");
		kv.list.mockImplementation(async (options) => {
			if (options?.prefix === "settings:all") throw new Error("KV list unavailable");
			return list(options);
		});
		const env = makeEnv({ KV: kv, DB: createMockDb().db });
		await expect(captureMonitorSnapshot(env)).rejects.toThrow("KV list unavailable");
		expect(kv.put).not.toHaveBeenCalled();
		expect(env.DB.prepare).not.toHaveBeenCalled();
	});

	it("settles the current batch before rejecting so failed attempts cannot leave untracked scans", async () => {
		const kv = createMockKV();
		let release!: () => void;
		const pending = new Promise<void>((resolve) => {
			release = resolve;
		});
		kv.list.mockImplementation(async (options) => {
			if (options?.prefix === "user:self:v2:") throw new Error("KV list unavailable");
			await pending;
			return { keys: [], list_complete: true, cursor: "" };
		});
		let settled = false;
		const result = loadMonitorOverview(makeEnv({ KV: kv })).catch((error) => {
			settled = true;
			return error;
		});
		try {
			await new Promise((resolve) => setTimeout(resolve, 0));
			expect(settled).toBe(false);
			expect(kv.list.mock.calls.length).toBeLessThanOrEqual(4);
		} finally {
			release();
		}
		expect(await result).toEqual(new Error("KV list unavailable"));
		expect(kv.list).toHaveBeenCalledTimes(4);
		expect(kv.put).not.toHaveBeenCalled();
	});

	it("lists metadata without singleton value GET and does not seed gens", async () => {
		const kv = createMockKV({
			"email_verify:1": JSON.stringify({ at: 1 }),
			"email_verify:2": JSON.stringify({ at: 2 }),
			"settings:all": JSON.stringify({ site: "x" }),
		});
		const env = makeEnv({ KV: kv });
		const data = await loadMonitorOverview(env);
		expect(kv.get).not.toHaveBeenCalled();
		expect(kv.put).not.toHaveBeenCalled();
		const settings = data.families.find((row) => row.family === "settings:all");
		expect(settings?.count).toBe(1);
		expect(settings?.footprint.kind).toBe("unknown");
		const online = data.families.find((row) => row.family === "email_verify");
		expect(online?.count).toBe(2);
		expect(online?.sampleKeys.every((key) => key.startsWith("email_verify:u_"))).toBe(true);
		expect(settings?.currentVersionCount).toBeNull();
		expect(online?.currentVersionCount).toBeNull();
		expect(settings?.expiredCount).toBeNull();
	});

	it("finds an exact singleton after sibling prefix keys and does not treat TTL as a generation", async () => {
		const kv = createMockKV();
		const keys = ["settings:all:v2", "settings:all"];
		kv.list = vi.fn(async (opts: { prefix?: string; cursor?: string; limit?: number } = {}) => {
			const prefix = opts.prefix ?? "";
			const matched = keys.filter((name) => name.startsWith(prefix));
			const from = opts.cursor ? matched.indexOf(opts.cursor) + 1 : 0;
			const slice = matched.slice(Math.max(0, from), Math.max(0, from) + 1);
			return {
				keys: slice.map((name) => ({
					name,
					metadata:
						name === "settings:all"
							? { schemaVersion: 3, expiresAt: Date.now() + 60_000, tier: "LONG" }
							: null,
				})),
				list_complete: from + slice.length >= matched.length,
				cursor: from + slice.length >= matched.length ? "" : slice[slice.length - 1],
			};
		}) as unknown as KVNamespace["list"];
		const env = makeEnv({ KV: kv });
		const data = await loadMonitorOverview(env);
		const settings = data.families.find((row) => row.family === "settings:all");
		expect(settings?.count).toBe(1);
		expect(settings?.countKind).toBe("observed");
		expect(settings?.currentVersionCount).toBeNull();
	});
});

describe("live overview handler", () => {
	it("does not GET singleton values", async () => {
		const kv = createMockKV({ "settings:all": JSON.stringify({ site: "x" }) });
		const env = makeEnv({ KV: kv });
		const res = await overview(createAdminRequest("GET", "/api/admin/kv/overview"), env);
		expect(res.status).toBe(200);
		expect(kv.get.mock.calls.every((call) => call[0] !== "settings:all")).toBe(true);
		expect(res.headers.get("Cache-Control")).toBe("no-store, private");
	});
});

describe("monitor masking and boundary metadata", () => {
	it("masks IP sample keys and hides names on hide families", async () => {
		const kv = createMockKV({
			"login-ip:10.1.2.3": "1",
			"refresh:abc": "tok",
		});
		const env = makeEnv({ KV: kv });
		const data = await loadMonitorOverview(env);
		const login = data.families.find((row) => row.family === "login-ip");
		expect(login?.sampleKeys.some((key) => key.includes("10.1") && key.includes("*.*"))).toBe(true);
		const refresh = data.families.find((row) => row.family === "refresh");
		expect(refresh?.sampleKeys).toEqual([]);
		expect(refresh?.presence).toBe("sensitive-hidden");
	});

	it("does not treat an exact miss past sibling scan as observed zero", async () => {
		const kv = createMockKV();
		kv.list = vi.fn(async (opts: { prefix?: string } = {}) => {
			if (opts.prefix === "settings:all") {
				return {
					keys: Array.from({ length: 32 }, (_, i) => ({ name: `settings:all:sib${i}` })),
					list_complete: false,
					cursor: "more",
				};
			}
			return { keys: [], list_complete: true, cursor: "" };
		}) as unknown as KVNamespace["list"];
		const data = await loadMonitorOverview(makeEnv({ KV: kv }));
		const settings = data.families.find((row) => row.family === "settings:all");
		expect(settings?.count).toBe(0);
		expect(settings?.countKind).toBe("unknown");
		expect(settings?.truncated).toBe(true);
		expect(settings?.currentVersionCount).toBeNull();
	});

	it("marks a capped prefix listing as at-least and never certifies generation from TTL", async () => {
		const kv = createMockKV();
		kv.list = vi.fn(async (opts: { prefix?: string } = {}) => {
			if (opts.prefix === "email_verify:") {
				return {
					keys: Array.from({ length: 1000 }, (_, i) => ({
						name: `email_verify:${i}`,
						metadata:
							i === 0
								? { contentUtf8Bytes: 8, expiresAt: 1, schemaVersion: 3 }
								: { expiresAt: Date.now() + 60_000 },
					})),
					list_complete: false,
					cursor: "more",
				};
			}
			return { keys: [], list_complete: true, cursor: "" };
		}) as unknown as KVNamespace["list"];
		const data = await loadMonitorOverview(makeEnv({ KV: kv }));
		const online = data.families.find((row) => row.family === "email_verify");
		expect(online?.count).toBe(1000);
		expect(online?.countKind).toBe("at-least");
		expect(online?.truncated).toBe(true);
		expect(online?.footprint).toEqual({ kind: "at-least", bytes: 8 });
		expect(online?.expiredCount).toBeGreaterThan(0);
		expect(online?.currentVersionCount).toBeNull();
		expect(online?.presence).toBe("present");
		expect(online?.actions.restriction).toBe("runtime-state");
	});

	it("observes exact singleton bytes from list metadata without a value GET", async () => {
		const kv = createMockKV();
		await kv.put("settings:all", "{}", {
			metadata: { contentUtf8Bytes: 40, expiresAt: Date.now() + 60_000 },
		});
		const data = await loadMonitorOverview(makeEnv({ KV: kv }));
		expect(kv.get).not.toHaveBeenCalled();
		const settings = data.families.find((row) => row.family === "settings:all");
		expect(settings?.footprint).toEqual({ kind: "observed", bytes: 40 });
		expect(settings?.expiredCount).toBe(0);
		expect(settings?.currentVersionCount).toBeNull();
	});

	it("masks IPv6 suffixes and hashes user ids", async () => {
		const kv = createMockKV({
			"login-ip:2001:db8:85a3:0:0:8a2e:370:7334": "1",
			"email_verify:99": "1",
		});
		const data = await loadMonitorOverview(makeEnv({ KV: kv }));
		const login = data.families.find((row) => row.family === "login-ip");
		expect(login?.sampleKeys.some((key) => key.startsWith("login-ip:2001:db8:85a3:0::"))).toBe(
			true,
		);
		const throttle = data.families.find((row) => row.family === "email_verify");
		expect(throttle?.sampleKeys[0]).toMatch(/^email_verify:u_[0-9a-f]{6}$/);
		const refresh = data.families.find((row) => row.family === "refresh");
		expect(refresh?.presence).toBe("absent");
		expect(refresh?.actions.restriction).toBe("runtime-state");
	});
});
