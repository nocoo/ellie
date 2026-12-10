import type { CacheTier } from "@ellie/types";
import type { Env } from "../env";
import { type KvFamilySpec, resolveFamilyForKey } from "./kv-registry";
import { CacheLoadLimitError, runCacheMutation, settleCacheLoads } from "./wrap";

type Stage = "read" | "load" | "validate" | "write" | "delete";

export class CacheManagementError extends Error {
	constructor(
		readonly code: string,
		readonly stage: Stage,
		message: string,
	) {
		super(message);
		this.name = "CacheManagementError";
	}
}

function businessEntry(key: string): KvFamilySpec & { tier: CacheTier } {
	const spec = resolveFamilyForKey(key);
	if (!spec?.tier || spec.status !== "shipped" || spec.valueSensitivity === "no-read") {
		throw new CacheManagementError(
			"NOT_ALLOWED",
			"validate",
			"Only enrolled business cache entries can be managed",
		);
	}
	return { ...spec, tier: spec.tier };
}

const mutations = new WeakMap<KVNamespace, Map<string, Promise<void>>>();

async function fence(env: Env, key: string): Promise<void> {
	try {
		await settleCacheLoads(env, key);
	} catch {
		throw new CacheManagementError(
			"BUSY",
			"validate",
			"An earlier cache fill is still pending; retry later",
		);
	}
}

async function serializeDelete(env: Env, key: string, action: () => Promise<void>): Promise<void> {
	let targets = mutations.get(env.KV);
	if (!targets) {
		targets = new Map();
		mutations.set(env.KV, targets);
	}
	const previous = targets.get(key);
	if (previous) return previous;
	if (targets.size >= 32) {
		throw new CacheManagementError("BUSY", "validate", "Cache management is busy; retry later");
	}
	const task = runCacheMutation(env, key, action)
		.catch((error) => {
			if (error instanceof CacheLoadLimitError) {
				throw new CacheManagementError("BUSY", "validate", error.message);
			}
			throw error;
		})
		.finally(() => {
			if (targets.get(key) === task) targets.delete(key);
		});
	targets.set(key, task);
	return task;
}

export async function deleteCacheEntry(env: Env, key: string): Promise<void> {
	businessEntry(key);
	return serializeDelete(env, key, async () => {
		await fence(env, key);
		try {
			await env.KV.delete(key);
		} catch {
			throw new CacheManagementError("DELETE_FAILED", "delete", "Cache deletion was not confirmed");
		}
	});
}
