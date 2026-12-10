import { describe, expect, it } from "vitest";
import {
	formatCompactNumber,
	formatDate,
	formatDateTime,
	formatExactDateTime,
	formatLocaleDate,
	formatNumber,
	formatRelativeTime,
} from "../src/viewmodels/formatting";

describe("formatNumber", () => {
	it("formats numbers and handles null/undefined/NaN", () => {
		expect(formatNumber(0)).toBe("0");
		expect(formatNumber(1234567)).toBe("1,234,567");
		expect(formatNumber(null)).toBe("0");
		expect(formatNumber(undefined)).toBe("0");
		expect(formatNumber(Number.NaN)).toBe("0");
	});
});

describe("formatCompactNumber", () => {
	it("formats small, K, and 万 ranges", () => {
		expect(formatCompactNumber(0)).toBe("0");
		expect(formatCompactNumber(999)).toBe("999");
		expect(formatCompactNumber(1000)).toBe("1.0K");
		expect(formatCompactNumber(5600)).toBe("5.6K");
		expect(formatCompactNumber(10000)).toBe("1.0万");
		expect(formatCompactNumber(12345)).toBe("1.2万");
	});
});

describe("formatDate / formatDateTime / formatExactDateTime / formatLocaleDate", () => {
	it("formats dates and rejects zero/invalid timestamps", () => {
		expect(formatDate(0)).toBe("");
		expect(formatDate(new Date(2003, 6, 14).getTime() / 1000)).toBe("2003-7-14");
		expect(formatDateTime(0)).toBe("");
		expect(formatDateTime(new Date(2013, 4, 19, 23, 40).getTime() / 1000)).toBe("2013-5-19 23:40");
		expect(formatLocaleDate(0)).toBeNull();
		expect(formatLocaleDate(-1)).toBeNull();
		expect(formatLocaleDate(Date.parse("2024-01-05T00:00:00Z") / 1000)).toMatch(
			/\d{4}\/\d{2}\/\d{2}/,
		);
	});

	it("formats deterministic Asia/Shanghai YYYY-MM-DD HH:mm including midnight", () => {
		expect(formatExactDateTime(0)).toBe("");
		expect(formatExactDateTime(-1)).toBe("");
		expect(formatExactDateTime(Number.NaN)).toBe("");
		expect(formatExactDateTime(Number.POSITIVE_INFINITY)).toBe("");
		expect(formatExactDateTime(Date.parse("2023-10-05T06:23:00Z") / 1000)).toBe("2023-10-05 14:23");
		expect(formatExactDateTime(Date.parse("2025-12-31T16:05:00Z") / 1000)).toBe("2026-01-01 00:05");
	});
});

describe("formatRelativeTime", () => {
	const NOW = Date.parse("2026-12-07T02:00:00Z") / 1000;

	it("returns empty string for invalid timestamps", () => {
		expect(formatRelativeTime(0, NOW)).toBe("");
		expect(formatRelativeTime(-10, NOW)).toBe("");
		expect(formatRelativeTime(Number.NaN, NOW)).toBe("");
	});

	it("formats seconds, minutes, hours, days, months, and years in Asia/Shanghai", () => {
		expect(formatRelativeTime(NOW - 30, NOW)).toBe("刚刚");
		expect(formatRelativeTime(NOW + 15, NOW)).toBe("刚刚");
		expect(formatRelativeTime(NOW - 300, NOW)).toBe("5分钟前");
		expect(formatRelativeTime(NOW - 7200, NOW)).toBe("2小时前");
		expect(formatRelativeTime(NOW - 86400 * 5, NOW)).toBe("5天前");
		expect(formatRelativeTime(Date.parse("2026-11-10T02:00:00Z") / 1000, NOW)).toBe("27天前");
		expect(formatRelativeTime(Date.parse("2026-11-07T02:00:00Z") / 1000, NOW)).toBe("1个月前");
		expect(formatRelativeTime(Date.parse("2026-07-01T02:00:00Z") / 1000, NOW)).toBe("5个月前");
		expect(formatRelativeTime(Date.parse("2023-12-05T02:00:00Z") / 1000, NOW)).toBe("3年前");
		expect(formatRelativeTime(Date.parse("2023-10-01T02:00:00Z") / 1000, NOW)).toBe("3年2个月前");
		expect(formatRelativeTime(Math.floor(Date.now() / 1000) - 5)).toBe("刚刚");
	});
});
