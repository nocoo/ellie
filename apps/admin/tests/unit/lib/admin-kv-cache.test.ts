import { describe, expect, it } from "vitest";
import {
	cacheMutationError,
	formatBytes,
	formatCount,
	formatFootprint,
	formatTtl,
	mutationNotice,
	TIER_SECONDS,
	tierFromTtl,
} from "../../../src/lib/admin-kv-cache";

describe("tierFromTtl", () => {
	it("maps legal tiers", () => {
		expect(tierFromTtl(60)).toBe("SHORT");
		expect(tierFromTtl(1800)).toBe("MEDIUM");
		expect(tierFromTtl(3600)).toBe("HOUR");
		expect(TIER_SECONDS.HOUR).toBe(3600);
		expect(tierFromTtl(86400)).toBe("LONG");
		expect(tierFromTtl(300)).toBeNull();
		expect(tierFromTtl("sticky")).toBeNull();
	});
});

describe("footprint and count formatting", () => {
	it("keeps unknown values distinct from zero", () => {
		expect(formatFootprint({ kind: "unknown" })).toBe("未知");
		expect(formatFootprint({ kind: "observed", bytes: 2048 })).toBe("已观察 2.0 KiB");
		expect(formatFootprint({ kind: "at-least", bytes: 100 })).toBe("至少 100 B");
		expect(
			formatFootprint({ kind: "estimated", bytes: 4096, sampleSize: 3, scanComplete: true }),
		).toContain("完整扫描");
		expect(
			formatFootprint({ kind: "estimated", bytes: 4096, sampleSize: 12, scanComplete: false }),
		).toContain("采样");
		expect(formatCount(null, "unknown")).toBe("未知");
		expect(formatCount(3, "at-least")).toBe("至少 3");
		expect(formatCount(3, "observed")).toBe("已发现 3");
	});
});

describe("ttl and byte formatting", () => {
	it("formats sticky, variable, and duration values", () => {
		expect(formatTtl("sticky")).toBe("持续保留");
		expect(formatTtl("variable")).toBe("按业务设置");
		expect(formatTtl(60)).toBe("SHORT · 60s");
		expect(formatTtl(1800)).toBe("MEDIUM · 30m");
		expect(formatTtl(3600)).toBe("HOUR · 1h");
		expect(formatTtl(86400)).toBe("LONG · 24h");
		expect(formatTtl(90_000)).toBe("1d");
		expect(formatTtl(7200)).toBe("2h");
		expect(formatTtl(120)).toBe("2m");
		expect(formatTtl(15)).toBe("15s");
		expect(formatBytes(512)).toBe("512 B");
		expect(formatBytes(2048)).toBe("2.0 KiB");
		expect(formatBytes(2 * 1024 * 1024)).toBe("2.0 MiB");
		expect(formatBytes(2 * 1024 * 1024 * 1024)).toBe("2.0 GiB");
	});
});

describe("cache mutation feedback", () => {
	it("formats error messages and mutation notices", () => {
		expect(cacheMutationError({ message: "不允许删除" })).toBe("不允许删除");
		expect(cacheMutationError({ code: "KV_DELETE_FAILED" })).toBe("KV_DELETE_FAILED");
		expect(cacheMutationError()).toBe("操作失败，请重试");
		expect(mutationNotice({ outcome: "invalidated", label: " 版块树" }).text).toContain(
			"已切换版本",
		);
		expect(
			mutationNotice({ outcome: "deleted", label: " settings:all", consistencyNote: "x" }).text,
		).toContain("已发送删除");
		expect(mutationNotice({ outcome: "failed", label: "删除" }).text).toBe("删除失败");
		expect(mutationNotice({ outcome: "failed", label: "删除", error: "BUSY" }).text).toContain(
			"BUSY",
		);
	});
});
