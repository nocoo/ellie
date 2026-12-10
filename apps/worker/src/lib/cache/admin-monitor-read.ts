import type { CacheTier } from "@ellie/types";
import type { Env } from "../env";
import { KV_REGISTRY, type KvFamilySpec, resolveFamilyForKey } from "./kv-registry";

export const OVERVIEW_HARD_CAP = 1000;
export const OVERVIEW_SAMPLE_SIZE = 5;
export const EXACT_SIBLING_SCAN = 32;
const EXACT_MAX_PAGES = 4;
const OVERVIEW_CONCURRENCY = 4;
export const MONITOR_SNAPSHOT_KEY = "admin:kv:snapshot:v1";

type Presence = "present" | "absent" | "sensitive-hidden";

export type MonitorFootprint = {
	kind: "observed" | "at-least" | "estimated" | "unknown";
	bytes: number | null;
};

export interface MonitorOverviewRow {
	family: string;
	displayName: string;
	category: string;
	status: string;
	pattern: string;
	ttl: number | "sticky" | "variable";
	tier: CacheTier | null;
	nameSensitivity: string;
	valueSensitivity: string;
	count: number;
	countKind: "observed" | "at-least" | "unknown";
	truncated: boolean;
	presence: Presence;
	currentGens?: { name: string; value: string | null }[];
	sampleKeys: string[];
	footprint: MonitorFootprint;
	expiredCount: number | null;
	currentVersionCount: number | null;
	actions: {
		deleteEntry: boolean;
		invalidateGroup: boolean;
		restriction: string | null;
	};
}

export interface MonitorOverview {
	families: MonitorOverviewRow[];
	observedAt: number;
	source: string;
}

function tierFromTtl(ttl: KvFamilySpec["ttl"]): CacheTier | null {
	if (ttl === 60) return "SHORT";
	if (ttl === 1800) return "MEDIUM";
	if (ttl === 86400) return "LONG";
	return null;
}

function classifyPresence(spec: KvFamilySpec, count: number): Presence {
	if (spec.nameSensitivity === "hide") {
		return count > 0 ? "sensitive-hidden" : "absent";
	}
	return count > 0 ? "present" : "absent";
}

function isRuntimeFamily(spec: KvFamilySpec): boolean {
	return (
		spec.category === "session" ||
		spec.category === "rate-limit" ||
		spec.category === "throttle" ||
		spec.category === "gen" ||
		spec.category === "sticky-stats" ||
		spec.category === "snapshot"
	);
}

export function familyActions(spec: KvFamilySpec): MonitorOverviewRow["actions"] {
	const hide = spec.nameSensitivity === "hide";
	return {
		deleteEntry: !!spec.tier && spec.valueSensitivity !== "no-read" && !hide,
		invalidateGroup: spec.refresh.kind.startsWith("bump-"),
		restriction: isRuntimeFamily(spec)
			? "runtime-state"
			: hide
				? "name-hidden"
				: spec.valueSensitivity === "no-read"
					? "value-forbidden"
					: null,
	};
}

function readListMetadata(entry: { metadata?: unknown; expiration?: number }): {
	contentUtf8Bytes: number | null;
	expiresAt: number | null;
} {
	const meta = entry.metadata;
	if (!meta || typeof meta !== "object") {
		return { contentUtf8Bytes: null, expiresAt: null };
	}
	const o = meta as Record<string, unknown>;
	const sizeBytes = typeof o.sizeBytes === "number" ? o.sizeBytes : null;
	const contentUtf8Bytes = typeof o.contentUtf8Bytes === "number" ? o.contentUtf8Bytes : sizeBytes;
	const expiresAt = typeof o.expiresAt === "number" ? o.expiresAt : null;
	return { contentUtf8Bytes, expiresAt };
}

async function shortHash(input: string): Promise<string> {
	const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
	const bytes = new Uint8Array(buf);
	return `${bytes[0].toString(16).padStart(2, "0")}${bytes[1].toString(16).padStart(2, "0")}${bytes[2].toString(16).padStart(2, "0")}`;
}

function maskIpSuffix(suffix: string): string {
	if (suffix.includes(".")) {
		const parts = suffix.split(".");
		if (parts.length === 4) return `${parts[0]}.${parts[1]}.*.*`;
	}
	if (suffix.includes(":")) {
		const parts = suffix.split(":");
		if (parts.length >= 4) return `${parts.slice(0, 4).join(":")}::*`;
	}
	return "***";
}

export async function maskKeyName(key: string, family: KvFamilySpec): Promise<string> {
	if (family.nameSensitivity === "public") return key;
	if (family.nameSensitivity === "hide") return "[hidden]";
	const suffix = key.slice(family.listPrefix.length);
	if (suffix.length === 0) return key;
	if (
		family.family === "login-ip" ||
		family.family === "login-lockout-ip" ||
		family.family === "reg-ip" ||
		family.family === "chk-usr-ip"
	) {
		return `${family.listPrefix}${maskIpSuffix(suffix)}`;
	}
	if (family.family === "email_verify" || family.family === "email_verify_lock") {
		return `${family.listPrefix}u_${await shortHash(suffix)}`;
	}
	return `${family.listPrefix}***`;
}

async function listMetadata(
	env: Env,
	prefix: string,
	hardCap: number,
): Promise<{
	keys: { name: string; expiration?: number; metadata?: unknown }[];
	truncated: boolean;
}> {
	const out: { name: string; expiration?: number; metadata?: unknown }[] = [];
	let cursor: string | undefined;
	let pages = 0;
	const pageLimit = 1000;
	const maxPages = Math.max(1, Math.ceil(hardCap / pageLimit));
	while (pages < maxPages) {
		const result = await env.KV.list({ prefix, cursor, limit: pageLimit });
		for (const entry of result.keys) {
			out.push({ name: entry.name, expiration: entry.expiration, metadata: entry.metadata });
			if (out.length >= hardCap) return { keys: out, truncated: !result.list_complete };
		}
		if (result.list_complete) return { keys: out, truncated: false };
		cursor = result.cursor;
		pages++;
	}
	return { keys: out, truncated: true };
}

/** Bound both keys and requests: expired/deleted KV keys can leave empty incomplete pages. */
export async function listExactMetadata(
	env: Env,
	name: string,
): Promise<{
	key: { name: string; expiration?: number; metadata?: unknown } | null;
	truncated: boolean;
}> {
	let cursor: string | undefined;
	let scanned = 0;
	for (let page = 0; page < EXACT_MAX_PAGES && scanned < EXACT_SIBLING_SCAN; page++) {
		const result = await env.KV.list({
			prefix: name,
			cursor,
			limit: Math.min(32, EXACT_SIBLING_SCAN - scanned),
		});
		for (const entry of result.keys) {
			if (entry.name === name) return { key: entry, truncated: false };
		}
		scanned += result.keys.length;
		if (result.list_complete) return { key: null, truncated: false };
		cursor = result.cursor;
	}
	return { key: null, truncated: true };
}

function record(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOverviewRow(value: unknown): boolean {
	return (
		record(value) &&
		typeof value.family === "string" &&
		typeof value.count === "number" &&
		record(value.footprint)
	);
}

function isOverviewSnapshot(value: unknown): value is MonitorOverview {
	return (
		record(value) &&
		typeof value.observedAt === "number" &&
		typeof value.source === "string" &&
		Array.isArray(value.families) &&
		value.families.every(isOverviewRow)
	);
}

function footprintFromOwned(
	owned: { metadata?: unknown; expiration?: number }[],
	truncated: boolean,
	now: number,
): Pick<MonitorOverviewRow, "footprint" | "expiredCount" | "currentVersionCount"> {
	let observedBytes = 0;
	let keysWithBytes = 0;
	let expiredCount: number | null = null;
	const currentVersionCount: number | null = null;
	for (const entry of owned) {
		const meta = readListMetadata(entry);
		if (meta.contentUtf8Bytes !== null) {
			observedBytes += meta.contentUtf8Bytes;
			keysWithBytes++;
		}
		if (meta.expiresAt !== null) {
			expiredCount = (expiredCount ?? 0) + (meta.expiresAt <= now ? 1 : 0);
		}
	}
	const footprint: MonitorFootprint =
		keysWithBytes === 0
			? { kind: "unknown", bytes: null }
			: truncated || keysWithBytes < owned.length
				? { kind: "at-least", bytes: observedBytes }
				: { kind: "observed", bytes: observedBytes };
	return { footprint, expiredCount, currentVersionCount };
}

async function overviewSamples(spec: KvFamilySpec, owned: { name: string }[]): Promise<string[]> {
	if (spec.nameSensitivity === "hide" || owned.length === 0) return [];
	return Promise.all(
		owned.slice(0, OVERVIEW_SAMPLE_SIZE).map((entry) => maskKeyName(entry.name, spec)),
	);
}

async function loadFamilyRow(
	env: Env,
	spec: KvFamilySpec,
	now: number,
): Promise<MonitorOverviewRow> {
	const listed =
		spec.keyKind === "exact"
			? await listExactMetadata(env, spec.listPrefix).then((found) => ({
					keys: found.key ? [found.key] : [],
					truncated: found.truncated,
					countKind: (found.truncated ? "unknown" : "observed") as MonitorOverviewRow["countKind"],
				}))
			: await listMetadata(env, spec.listPrefix, OVERVIEW_HARD_CAP).then((found) => ({
					keys: found.keys.filter(
						(entry) => resolveFamilyForKey(entry.name)?.family === spec.family,
					),
					truncated: found.truncated,
					countKind: (found.truncated ? "at-least" : "observed") as MonitorOverviewRow["countKind"],
				}));
	return {
		family: spec.family,
		displayName: spec.displayName,
		category: spec.category,
		status: spec.status,
		pattern: spec.pattern,
		ttl: spec.ttl,
		tier: spec.tier ?? tierFromTtl(spec.ttl),
		nameSensitivity: spec.nameSensitivity,
		valueSensitivity: spec.valueSensitivity,
		count: listed.keys.length,
		countKind: listed.countKind,
		truncated: listed.truncated,
		presence: classifyPresence(spec, listed.keys.length),
		currentGens: spec.genKeys?.map((name) => ({ name, value: null })),
		sampleKeys: await overviewSamples(spec, listed.keys),
		...footprintFromOwned(listed.keys, listed.truncated, now),
		actions: familyActions(spec),
	};
}

/** Pure registry + bounded KV.list metadata. No value GET, no gen seeding, no metrics writes. */
export async function loadMonitorOverview(env: Env): Promise<MonitorOverview> {
	const now = Date.now();
	const families: MonitorOverviewRow[] = [];
	// Keep fan-out below Workers' six outgoing connections and preserve registry order.
	for (let offset = 0; offset < KV_REGISTRY.length; offset += OVERVIEW_CONCURRENCY) {
		const rows = await Promise.allSettled(
			KV_REGISTRY.slice(offset, offset + OVERVIEW_CONCURRENCY).map((spec) =>
				loadFamilyRow(env, spec, now),
			),
		);
		for (const row of rows) {
			if (row.status === "rejected") throw row.reason;
			families.push(row.value);
		}
	}
	return { families, observedAt: now, source: "registry+kv-list-metadata" };
}

/** Opening Admin never scans or refreshes the saved observation. */
export async function readMonitorSnapshot(env: Env): Promise<MonitorOverview | null> {
	const value = await env.KV.get(MONITOR_SNAPSHOT_KEY, "json");
	if (value === null) return null;
	if (!isOverviewSnapshot(value)) {
		throw new Error("Saved cache snapshot is invalid; generate a new snapshot");
	}
	return value;
}

/** One explicit bounded scan, one KV write; preserve the previous snapshot on failure. */
export async function captureMonitorSnapshot(env: Env): Promise<MonitorOverview> {
	const data = await loadMonitorOverview(env);
	await env.KV.put(MONITOR_SNAPSHOT_KEY, JSON.stringify(data));
	return data;
}
