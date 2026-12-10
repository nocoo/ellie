import {
	type SanitizeResult,
	type SanitizeStats,
	sanitizeRichHtmlWithStats,
} from "@ellie/shared/safe-rich-html";

export type { SanitizeResult, SanitizeStats };

export function sanitizeForumAnnouncement(raw: string): SanitizeResult {
	return sanitizeRichHtmlWithStats(raw);
}

export const ANNOUNCEMENT_MAX_BYTES = 4096;

export interface AnnouncementValidation {
	ok: boolean;
	code?: "TOO_LONG" | "INVALID_TYPE";
	html?: string;
	stats?: SanitizeStats;
}

export function prepareAnnouncement(raw: unknown): AnnouncementValidation {
	if (typeof raw !== "string") {
		return { ok: false, code: "INVALID_TYPE" };
	}
	const { html, stats } = sanitizeRichHtmlWithStats(raw);
	if (new TextEncoder().encode(html).byteLength > ANNOUNCEMENT_MAX_BYTES) {
		return { ok: false, code: "TOO_LONG" };
	}
	return { ok: true, html, stats };
}
