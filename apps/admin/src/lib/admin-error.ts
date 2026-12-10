// admin-error.ts — Helpers for surfacing failed admin mutations to the UI.
//
// All admin viewmodel handlers can route caught errors through `extractErrorMessage`
// to produce a single human-readable string suitable for AdminInlineMessage banners
// or dialog inline error slots. Worker `details` are intentionally NOT mapped to
// per-field UI in this batch — we only surface the top-level message.

import { ApiError } from "@ellie/shared";

export function extractErrorMessage(err: unknown, fallback = "操作失败，请稍后重试"): string {
	if (err instanceof ApiError) {
		return err.message || err.code || fallback;
	}
	if (err instanceof Error) {
		return err.message || fallback;
	}
	return fallback;
}
