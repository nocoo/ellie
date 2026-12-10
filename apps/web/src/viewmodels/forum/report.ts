import { ApiError, apiClient } from "@/lib/api-client";

export const REPORT_REASONS = [
	"垃圾广告",
	"违规内容",
	"人身攻击",
	"虚假信息",
	"侵权内容",
	"其他",
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export type ReportTargetType = "thread" | "post" | "user";

/**
 * Report submission payload (frontend-friendly).
 *
 * Use {targetType, targetId} for new code. The legacy {postId} form is kept
 * as a backwards-compatible shortcut and is equivalent to
 * {targetType: 'post', targetId: postId}.
 */
export type ReportPayload =
	| { targetType: ReportTargetType; targetId: number; reason: ReportReason }
	| { postId: number; reason: ReportReason };

export interface ReportResult {
	id: number;
	type: ReportTargetType;
	targetId: number;
	reason: string;
	createdAt: number;
}

export interface ReportPermission {
	allowed: boolean;
	reason?: string;
}

export async function checkReportPermission(): Promise<ReportPermission> {
	try {
		const result = await apiClient.get<ReportPermission>("/api/v1/posting-permission");
		return result.data;
	} catch (err) {
		if (err instanceof ApiError) {
			return { allowed: false, reason: err.message };
		}
		throw err;
	}
}

/**
 * Normalize a ReportPayload into the API contract { type, targetId, reason }.
 * Accepts both the new {targetType,targetId} form and the legacy {postId} form.
 */
function normalizeReportPayload(payload: ReportPayload): {
	type: ReportTargetType;
	targetId: number;
	reason: ReportReason;
} {
	if ("targetType" in payload) {
		return { type: payload.targetType, targetId: payload.targetId, reason: payload.reason };
	}
	return { type: "post", targetId: payload.postId, reason: payload.reason };
}

export async function submitReport(
	payload: ReportPayload & { capToken?: string },
): Promise<ReportResult> {
	const apiPayload = { ...normalizeReportPayload(payload), capToken: payload.capToken };
	const result = await apiClient.post<ReportResult>("/api/v1/reports", apiPayload);
	return result.data;
}

export { ApiError };
