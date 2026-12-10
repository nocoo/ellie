import type { CacheDescriptor } from "@ellie/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteCacheEntry } from "../../../../src/lib/cache/manage";
import { getThreadRows, readingCacheKey } from "../../../../src/lib/cache/thread-loaders";
import {
	CacheLoadLimitError,
	cacheGetOrSet,
	runCacheMutation,
} from "../../../../src/lib/cache/wrap";
import { readingFixture } from "./thread-cache-fixture";

let f: ReturnType<typeof readingFixture>;
const descriptor: CacheDescriptor = {
	family: "thread:entity",
	params: { threadId: 1 },
	scope: "internal",
};
const options = { ...descriptor, tier: "MEDIUM" as const };

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

async function seed() {
	await getThreadRows(f.env, undefined, [1]);
	return readingCacheKey(f.env, descriptor);
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(Date.UTC(2026, 8, 17));
	f = readingFixture();
	f.thread(1);
	f.post(1);
});

afterEach(() => {
	f.close();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe("cache management deleteCacheEntry", () => {
	it("deletes enrolled business entries and leaves D1 unchanged", async () => {
		const key = await seed();
		expect(f.values.has(key)).toBe(true);
		await deleteCacheEntry(f.env, key);
		expect(f.values.has(key)).toBe(false);
		expect(f.sqlite.prepare("SELECT COUNT(*) AS count FROM threads").get()).toMatchObject({
			count: 1,
		});
	});

	it("coalesces duplicate concurrent deletes for the same key", async () => {
		const key = await seed();
		const gate = deferred<void>();
		vi.mocked(f.env.KV.delete).mockImplementation(async (k: string) => {
			await gate.promise;
			f.values.delete(k);
		});
		const p1 = deleteCacheEntry(f.env, key);
		const p2 = deleteCacheEntry(f.env, key);
		gate.resolve();
		await Promise.all([p1, p2]);
		expect(f.env.KV.delete).toHaveBeenCalledTimes(1);
		expect(f.values.has(key)).toBe(false);
	});

	it("delete failure and unsafe runtime keys never report success", async () => {
		const key = await seed();
		const original = f.values.get(key);
		vi.mocked(f.env.KV.delete).mockRejectedValue(new Error("429"));
		await expect(deleteCacheEntry(f.env, key)).rejects.toMatchObject({
			code: "DELETE_FAILED",
			stage: "delete",
		});
		expect(f.values.get(key)).toBe(original);
		vi.mocked(f.env.KV.get).mockClear();
		for (const unsafe of [
			"unknown:key",
			"session:secret",
			"auth:refresh:token",
			"thread:meta:gen:1",
		]) {
			await expect(deleteCacheEntry(f.env, unsafe)).rejects.toMatchObject({ code: "NOT_ALLOWED" });
		}
		expect(f.env.KV.get).not.toHaveBeenCalled();
	});

	it("a live miss started during deletion cannot refill the deleted entry after completion", async () => {
		const key = await seed();
		f.values.delete(key);
		const deletingStarted = deferred<void>();
		const deleted = deferred<void>();
		const loaded = deferred<unknown>();
		vi.mocked(f.env.KV.delete).mockImplementation(async (name) => {
			deletingStarted.resolve();
			await deleted.promise;
			f.values.delete(name);
		});
		const deletion = deleteCacheEntry(f.env, key);
		await deletingStarted.promise;
		const reading = cacheGetOrSet(f.env, undefined, key, () => loaded.promise, options);
		deleted.resolve();
		await deletion;
		loaded.resolve({ id: 1, subject: "Thread 1" });
		await reading;
		expect(f.values.has(key)).toBe(false);
	});

	it("32 concurrent distinct management targets => 33rd throws BUSY and frees capacity on finish", async () => {
		const running: Promise<unknown>[] = [];
		const gates: (() => void)[] = [];
		const keys: string[] = [];
		for (let i = 1; i <= 32; i++) {
			f.thread(100 + i);
			const d: CacheDescriptor = {
				family: "thread:entity",
				params: { threadId: 100 + i },
				scope: "internal",
			};
			keys.push(await readingCacheKey(f.env, d));
		}
		const origDelete = f.env.KV.delete;
		vi.mocked(f.env.KV.delete).mockImplementation(async (k: string) => {
			const { promise, resolve } = deferred<void>();
			gates.push(resolve);
			return promise.then(() => origDelete(k));
		});
		for (let i = 0; i < 32; i++) running.push(deleteCacheEntry(f.env, keys[i]));

		f.thread(199);
		const k33 = await readingCacheKey(f.env, {
			family: "thread:entity",
			params: { threadId: 199 },
			scope: "internal",
		});
		await expect(deleteCacheEntry(f.env, k33)).rejects.toMatchObject({
			code: "BUSY",
			stage: "validate",
		});

		vi.mocked(f.env.KV.delete).mockReset();
		vi.mocked(f.env.KV.delete).mockImplementation(async (k: string) => {
			f.values.delete(k);
		});
		for (const gate of gates) gate();
		await Promise.all(running);
		await expect(deleteCacheEntry(f.env, k33)).resolves.toBeUndefined();
	});

	it("caps total pending explicit mutations at 1024 and recovers capacity on completion", async () => {
		const running: Promise<unknown>[] = [];
		const gates: (() => void)[] = [];
		for (let i = 0; i < 1024; i++) {
			const { promise, resolve } = deferred<void>();
			gates.push(resolve);
			running.push(
				runCacheMutation(f.env, `test:key:${i}`, async () => {
					await promise;
				}),
			);
		}
		await expect(runCacheMutation(f.env, "test:key:overflow", async () => {})).rejects.toThrow(
			CacheLoadLimitError,
		);
		for (const g of gates) g();
		await Promise.all(running);
		await expect(runCacheMutation(f.env, "test:key:recovered", async () => "ok")).resolves.toBe(
			"ok",
		);
	});
});
