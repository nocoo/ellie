import { describe, expect, it } from "vitest";
import {
	formatCompactNumber,
	formatDate,
	formatDateTime,
	formatExactDateTime,
	formatLocaleDate,
	formatNumber,
	formatRelativeTime,
} from "@/viewmodels/shared/formatting";

describe("formatNumber", () => {
	it("formats numbers with thousand separators", () => {
		expect(formatNumber(1234567)).toBe("1,234,567");
	});

	it("returns '0' for null", () => {
		expect(formatNumber(null)).toBe("0");
	});

	it("returns '0' for undefined", () => {
		expect(formatNumber(undefined)).toBe("0");
	});

	it("returns '0' for NaN", () => {
		expect(formatNumber(Number.NaN)).toBe("0");
	});

	it("formats zero", () => {
		expect(formatNumber(0)).toBe("0");
	});
});

describe("formatCompactNumber", () => {
	it("formats numbers >= 10000 with 万", () => {
		expect(formatCompactNumber(10000)).toBe("1.0万");
		expect(formatCompactNumber(12345)).toBe("1.2万");
	});

	it("formats numbers >= 1000 with K", () => {
		expect(formatCompactNumber(1000)).toBe("1.0K");
		expect(formatCompactNumber(1500)).toBe("1.5K");
	});

	it("formats numbers < 1000 with locale", () => {
		expect(formatCompactNumber(999)).toBe("999");
		expect(formatCompactNumber(0)).toBe("0");
	});
});

describe("formatDate", () => {
	it("returns empty string for 0", () => {
		expect(formatDate(0)).toBe("");
	});

	it("formats timestamp to date without zero-padding", () => {
		// 2003-07-14 in some timezone — just check pattern
		const result = formatDate(1058140800);
		expect(result).toMatch(/^\d{4}-\d{1,2}-\d{1,2}$/);
	});
});

describe("formatDateTime", () => {
	it("returns empty string for 0", () => {
		expect(formatDateTime(0)).toBe("");
	});

	it("formats timestamp with zero-padded time", () => {
		const result = formatDateTime(1058140800);
		expect(result).toMatch(/^\d{4}-\d{1,2}-\d{1,2} \d{2}:\d{2}$/);
	});
});

describe("formatExactDateTime", () => {
	it("returns empty string for zero, negative, or non-finite timestamps", () => {
		expect(formatExactDateTime(0)).toBe("");
		expect(formatExactDateTime(-1)).toBe("");
		expect(formatExactDateTime(Number.NaN)).toBe("");
		expect(formatExactDateTime(Number.POSITIVE_INFINITY)).toBe("");
	});

	it("formats deterministic Asia/Shanghai YYYY-MM-DD HH:mm including midnight", () => {
		// 2023-10-05 14:23:00+08:00 === 2023-10-05T06:23:00Z
		const ts = Date.parse("2023-10-05T06:23:00Z") / 1000;
		expect(formatExactDateTime(ts)).toBe("2023-10-05 14:23");

		// 2026-01-01 00:05:00+08:00 === 2025-12-31T16:05:00Z
		const midnight = Date.parse("2025-12-31T16:05:00Z") / 1000;
		expect(formatExactDateTime(midnight)).toBe("2026-01-01 00:05");
	});
});

describe("formatLocaleDate", () => {
	it("returns null for 0", () => {
		expect(formatLocaleDate(0)).toBeNull();
	});

	it("returns null for negative", () => {
		expect(formatLocaleDate(-1)).toBeNull();
	});

	it("returns formatted date string for valid timestamp", () => {
		const result = formatLocaleDate(1700000000);
		expect(result).not.toBeNull();
		// Should be a locale date string
		expect(result?.length).toBeGreaterThan(0);
	});
});

describe("formatRelativeTime", () => {
	// Fixed Asia/Shanghai reference: 2026-12-07 10:00:00+08:00
	const NOW = Date.parse("2026-12-07T02:00:00Z") / 1000;

	it("returns empty string for zero, negative, or non-finite timestamps", () => {
		expect(formatRelativeTime(0, NOW)).toBe("");
		expect(formatRelativeTime(-10, NOW)).toBe("");
		expect(formatRelativeTime(Number.NaN, NOW)).toBe("");
	});

	it("returns '刚刚' for < 60s ago or slightly future timestamps", () => {
		expect(formatRelativeTime(NOW - 30, NOW)).toBe("刚刚");
		expect(formatRelativeTime(NOW + 15, NOW)).toBe("刚刚");
	});

	it("returns X分钟前 for < 1h ago", () => {
		expect(formatRelativeTime(NOW - 300, NOW)).toBe("5分钟前");
	});

	it("returns X小时前 for < 24h ago", () => {
		expect(formatRelativeTime(NOW - 7200, NOW)).toBe("2小时前");
	});

	it("returns X天前 when elapsed is under one calendar month", () => {
		expect(formatRelativeTime(NOW - 86400 * 5, NOW)).toBe("5天前");
		// 2026-11-10 to 2026-12-07: day 7 < day 10 → 0 full months → 27天前
		const lastMonthLaterDay = Date.parse("2026-11-10T02:00:00Z") / 1000;
		expect(formatRelativeTime(lastMonthLaterDay, NOW)).toBe("27天前");
	});

	it("returns X个月前 for 1 to 11 calendar months ago", () => {
		const oneMonthAgo = Date.parse("2026-11-07T02:00:00Z") / 1000;
		expect(formatRelativeTime(oneMonthAgo, NOW)).toBe("1个月前");

		const fiveMonthsAgo = Date.parse("2026-07-01T02:00:00Z") / 1000;
		expect(formatRelativeTime(fiveMonthsAgo, NOW)).toBe("5个月前");
	});

	it("returns X年前 for exact year boundaries and X年Y个月前 otherwise", () => {
		const exactThreeYears = Date.parse("2023-12-05T02:00:00Z") / 1000;
		expect(formatRelativeTime(exactThreeYears, NOW)).toBe("3年前");

		const threeYearsTwoMonths = Date.parse("2023-10-01T02:00:00Z") / 1000;
		expect(formatRelativeTime(threeYearsTwoMonths, NOW)).toBe("3年2个月前");

		const threeYearsOneMonth = Date.parse("2023-10-20T02:00:00Z") / 1000;
		expect(formatRelativeTime(threeYearsOneMonth, NOW)).toBe("3年1个月前");
	});

	it("defaults nowSec to current wall clock when omitted", () => {
		const justNow = Math.floor(Date.now() / 1000) - 5;
		expect(formatRelativeTime(justNow)).toBe("刚刚");
	});
});
