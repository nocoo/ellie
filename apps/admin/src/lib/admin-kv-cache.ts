// Pure helpers for the Admin KV cache controls UI.

import { CACHE_TTL_SECONDS, type CacheTier } from "@ellie/types";

export type { CacheTier };

export type FootprintKind = "observed" | "at-least" | "estimated" | "unknown";

export type Footprint =
	| { kind: "observed"; bytes: number }
	| { kind: "at-least"; bytes: number }
	| { kind: "estimated"; bytes: number; sampleSize: number; scanComplete: boolean }
	| { kind: "unknown" };

export type CountKind = "observed" | "at-least" | "unknown";

export const TIER_SECONDS = CACHE_TTL_SECONDS;

export function tierFromTtl(ttl: number | "sticky" | "variable"): CacheTier | null {
	if (ttl === 60) return "SHORT";
	if (ttl === 1800) return "MEDIUM";
	if (ttl === 3600) return "HOUR";
	if (ttl === 86400) return "LONG";
	return null;
}

export function formatTtl(ttl: number | "sticky" | "variable"): string {
	if (ttl === "sticky") return "持续保留";
	if (ttl === "variable") return "按业务设置";
	const tier = tierFromTtl(ttl);
	if (tier === "SHORT") return "SHORT · 60s";
	if (tier === "MEDIUM") return "MEDIUM · 30m";
	if (tier === "HOUR") return "HOUR · 1h";
	if (tier === "LONG") return "LONG · 24h";
	if (ttl >= 86400) return `${Math.round(ttl / 86400)}d`;
	if (ttl >= 3600) return `${Math.round(ttl / 3600)}h`;
	if (ttl >= 60) return `${Math.round(ttl / 60)}m`;
	return `${ttl}s`;
}

export function formatBytes(n: number): string {
	if (n < 1024) return `${n} B`;
	if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
	if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MiB`;
	return `${(n / (1024 * 1024 * 1024)).toFixed(1)} GiB`;
}

export function formatFootprint(fp: Footprint): string {
	if (fp.kind === "unknown") return "未知";
	const size = formatBytes(fp.bytes);
	if (fp.kind === "observed") return `已观察 ${size}`;
	if (fp.kind === "at-least") return `至少 ${size}`;
	const coverage = fp.scanComplete ? "完整扫描" : "采样";
	return `估算 ${size}（${coverage}，样本 ${fp.sampleSize}）`;
}

export function formatCount(count: number | null, kind: CountKind): string {
	if (kind === "unknown" || count === null) return "未知";
	const n = count.toLocaleString("zh-CN");
	if (kind === "at-least") return `至少 ${n}`;
	return `已发现 ${n}`;
}

export type MutationOutcome = "deleted" | "invalidated" | "failed";

export function cacheMutationError(error?: { code?: string; message?: string } | null): string {
	if (error?.message) return error.message;
	if (error?.code) return error.code;
	return "操作失败，请重试";
}

export function mutationNotice(input: {
	outcome: MutationOutcome;
	label: string;
	error?: string;
	consistencyNote?: string;
}): { type: "success" | "error"; text: string } {
	if (input.outcome === "failed") {
		return {
			type: "error",
			text: input.error ? `${input.label}失败：${input.error}` : `${input.label}失败`,
		};
	}
	const note = input.consistencyNote ? " 其他节点可能存在短暂同步延迟。" : "";
	const verb = input.outcome === "deleted" ? "已发送删除" : "已切换版本";
	return { type: "success", text: `${verb}${input.label}${note}` };
}
