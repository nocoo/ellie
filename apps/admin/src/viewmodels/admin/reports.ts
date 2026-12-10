import { apiClient, type PaginatedResponse } from "@/lib/api-client";

export type ReportStatus = "pending" | "resolved" | "dismissed";

export type ReportType = "thread" | "post" | "user";

export interface Report {
	id: number;
	type: ReportType;
	targetId: number;
	reporterId: number;
	reporterName: string;
	reason: string;
	status: ReportStatus;
	handlerId: number | null;
	handlerName: string;
	handledAt: number | null;
	createdAt: number;
	threadId: number | null;
	targetTitle: string | null;
	targetName: string | null;
}

export interface ReportListParams {
	status?: ReportStatus;
	type?: ReportType;
	reporterId?: number;
	page?: number;
	limit?: number;
}

export interface BatchResult {
	affected: number;
	skipped: number;
}

export const REPORT_STATUS_OPTIONS: { value: ReportStatus | ""; label: string }[] = [
	{ value: "", label: "全部状态" },
	{ value: "pending", label: "待处理" },
	{ value: "resolved", label: "已处理" },
	{ value: "dismissed", label: "已驳回" },
];

export const STATUS_LABELS: Record<ReportStatus, string> = {
	pending: "待处理",
	resolved: "已处理",
	dismissed: "已驳回",
};

export const REPORT_TYPE_OPTIONS: { value: ReportType | ""; label: string }[] = [
	{ value: "", label: "全部类型" },
	{ value: "thread", label: "主题" },
	{ value: "post", label: "回帖" },
	{ value: "user", label: "用户" },
];

export const TYPE_LABELS: Record<ReportType, string> = {
	thread: "主题",
	post: "回帖",
	user: "用户",
};

export function getReportTargetAdminLink(report: Report): string | null {
	if (report.type === "thread") {
		return report.threadId ? `/admin/threads/${report.threadId}` : null;
	}
	if (report.type === "post") {
		return report.threadId ? `/admin/threads/${report.threadId}` : null;
	}
	return report.targetName ? `/admin/users/${report.targetId}` : null;
}

export function getReportTargetLabel(report: Report): string {
	if (report.type === "user") {
		return report.targetName ? `@${report.targetName}` : `#${report.targetId}`;
	}
	return report.targetTitle ? report.targetTitle : `#${report.targetId}`;
}

export function buildReportSearchParams(
	params: ReportListParams,
): Record<string, string | number | undefined> {
	return {
		page: params.page,
		limit: params.limit,
		status: params.status || undefined,
		type: params.type || undefined,
		reporterId: params.reporterId,
	};
}

export async function fetchReports(
	params: ReportListParams = {},
): Promise<PaginatedResponse<Report>> {
	return apiClient.getList<Report>("/api/admin/reports", buildReportSearchParams(params));
}

export async function updateReportStatus(id: number, status: ReportStatus): Promise<Report> {
	const res = await apiClient.patch<Report>(`/api/admin/reports/${id}`, { status });
	return res.data;
}

export async function batchDeleteReports(ids: number[]): Promise<BatchResult> {
	const res = await apiClient.post<BatchResult>("/api/admin/reports/batch-delete", { ids });
	return res.data;
}
