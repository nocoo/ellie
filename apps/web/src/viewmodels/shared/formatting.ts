// viewmodels/shared/formatting.ts — Unified date/time/number formatting utilities
// Single source of truth for timestamp and number display across forum pages.
// All timestamp functions accept Unix epoch seconds (not milliseconds).

// ---------------------------------------------------------------------------
// Number formatters
// ---------------------------------------------------------------------------

/**
 * Format number with thousand separators: 1234567 → "1,234,567".
 * Uses locale-aware formatting for consistent display.
 * Returns "0" for undefined/null/NaN values.
 */
export function formatNumber(n: number | undefined | null): string {
	if (n == null || Number.isNaN(n)) return "0";
	return n.toLocaleString("zh-CN");
}

/**
 * Format count with compact notation for large numbers.
 * - < 10000: "1,234" (with thousand separator)
 * - >= 10000: "1.2万"
 * - >= 1000 && < 10000: "1.2K" (optional, kept for backward compat)
 *
 * Use formatNumber() for full precision display.
 */
export function formatCompactNumber(n: number): string {
	if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
	if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
	return n.toLocaleString("zh-CN");
}

// ---------------------------------------------------------------------------
// Absolute formatters
// ---------------------------------------------------------------------------

/**
 * Format timestamp to absolute date: "2003-7-14" (no zero-padding).
 * Returns empty string for zero/invalid timestamps.
 */
export function formatDate(timestamp: number): string {
	if (timestamp === 0) return "";
	const d = new Date(timestamp * 1000);
	return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/**
 * Format timestamp to absolute date-time: "2013-5-19 23:40".
 * Date part has no zero-padding; hours/minutes are zero-padded.
 * Returns empty string for zero/invalid timestamps.
 */
export function formatDateTime(timestamp: number): string {
	if (timestamp === 0) return "";
	const d = new Date(timestamp * 1000);
	const h = String(d.getHours()).padStart(2, "0");
	const m = String(d.getMinutes()).padStart(2, "0");
	return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${h}:${m}`;
}

const SHANGHAI_PARTS_FORMATTER = new Intl.DateTimeFormat("en-US", {
	timeZone: "Asia/Shanghai",
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
});

interface ShanghaiDateParts {
	year: number;
	month: number;
	day: number;
	monthPadded: string;
	dayPadded: string;
	hour: string;
	minute: string;
}

function getShanghaiDateParts(timestampSec: number): ShanghaiDateParts {
	const parts = SHANGHAI_PARTS_FORMATTER.formatToParts(new Date(timestampSec * 1000));
	let year = 0;
	let month = 0;
	let day = 0;
	let monthPadded = "01";
	let dayPadded = "01";
	let hour = "00";
	let minute = "00";
	for (const part of parts) {
		if (part.type === "year") year = Number(part.value);
		else if (part.type === "month") {
			month = Number(part.value);
			monthPadded = part.value;
		} else if (part.type === "day") {
			day = Number(part.value);
			dayPadded = part.value;
		} else if (part.type === "hour") hour = part.value;
		else if (part.type === "minute") minute = part.value;
	}
	return { year, month, day, monthPadded, dayPadded, hour, minute };
}

/**
 * Format timestamp in Asia/Shanghai timezone as "YYYY-MM-DD HH:mm" for hover tooltips.
 * Deterministic across SSR and client timezones.
 */
export function formatExactDateTime(timestamp: number): string {
	if (!Number.isFinite(timestamp) || timestamp <= 0) return "";
	const p = getShanghaiDateParts(timestamp);
	return `${p.year}-${p.monthPadded}-${p.dayPadded} ${p.hour}:${p.minute}`;
}

/**
 * Format timestamp to locale date with zero-padding: "2024/01/05".
 * Returns null for zero/negative timestamps.
 * Used for profile "last activity" displays.
 */
export function formatLocaleDate(timestamp: number): string | null {
	if (timestamp <= 0) return null;
	const d = new Date(timestamp * 1000);
	return d.toLocaleDateString("zh-CN", {
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	});
}

// ---------------------------------------------------------------------------
// Relative formatter
// ---------------------------------------------------------------------------

/**
 * Format timestamp as full-range Chinese relative time using Asia/Shanghai calendar math:
 * - < 60s: "刚刚"
 * - < 1h: "X分钟前"
 * - < 24h: "X小时前"
 * - < 1 calendar month: "X天前"
 * - < 12 calendar months: "X个月前"
 * - >= 12 calendar months: "X年前" or "X年Y个月前"
 *
 * Returns empty string for non-positive or non-finite timestamps.
 */
export function formatRelativeTime(timestamp: number, nowSec = Date.now() / 1000): string {
	if (!Number.isFinite(timestamp) || timestamp <= 0) return "";
	const diff = nowSec - timestamp;
	if (diff < 60) return "刚刚";
	if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`;
	if (diff < 86400) return `${Math.floor(diff / 3600)}小时前`;

	const nowParts = getShanghaiDateParts(nowSec);
	const pastParts = getShanghaiDateParts(timestamp);
	let months = (nowParts.year - pastParts.year) * 12 + (nowParts.month - pastParts.month);
	if (nowParts.day < pastParts.day) months -= 1;

	if (months < 1) return `${Math.floor(diff / 86400)}天前`;
	if (months < 12) return `${months}个月前`;

	const years = Math.floor(months / 12);
	const remMonths = months % 12;
	return remMonths > 0 ? `${years}年${remMonths}个月前` : `${years}年前`;
}
