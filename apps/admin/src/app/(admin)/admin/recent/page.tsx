"use client";

import { getAttachmentUrl } from "@ellie/shared";
import { contentToText } from "@ellie/shared/content";
import {
	Button,
	Input,
	LayerCard,
	SegmentControl,
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@nocoo/basalt";
import { Loader } from "@nocoo/basalt/components/loader";
import { PageHeader } from "@nocoo/basalt/components/page-header";
import {
	Activity,
	MessageSquare,
	MessagesSquare,
	Paperclip,
	Trash2,
	Users,
} from "@nocoo/basalt/icons";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AdminBatchBar, type BatchAction } from "@/components/admin/admin-batch-bar";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminDataTable, type ColumnDef } from "@/components/admin/admin-data-table";
import { AdminInlineMessage } from "@/components/admin/admin-inline-message";
import { AdminMetrics } from "@/components/admin/admin-metrics";
import { AdminPagination, type PaginationInfo } from "@/components/admin/admin-pagination";
import {
	AttachmentLightbox,
	type AttachmentPreviewImage,
} from "@/components/admin/attachment-lightbox";
import { buildAttachmentColumns } from "@/components/admin/columns/attachment-columns";
import { buildPostColumns } from "@/components/admin/columns/post-columns";
import { buildThreadColumns } from "@/components/admin/columns/thread-columns";
import { buildUserColumns } from "@/components/admin/columns/user-columns";
import { extractErrorMessage } from "@/lib/admin-error";
import { apiClient } from "@/lib/api-client";
import type { Attachment } from "@/viewmodels/admin/attachments";
import type { Post } from "@/viewmodels/admin/posts";
import {
	fetchRecentAttachments,
	fetchRecentPosts,
	fetchRecentThreads,
	fetchRecentUsers,
	TAB_LABELS,
	type TabKey,
	TIME_RANGE_LABELS,
	type TimeRange,
	timeRangeToBounds,
} from "@/viewmodels/admin/recent";
import type { Thread } from "@/viewmodels/admin/threads";
import { useAdminConfirm } from "@/viewmodels/admin/use-admin-crud";

const ALL_TABS: TabKey[] = ["users", "threads", "posts", "attachments"];
const TAB_ICONS = {
	users: Users,
	threads: MessagesSquare,
	posts: MessageSquare,
	attachments: Paperclip,
};
const TAB_EMPTY_MESSAGES: Record<TabKey, string> = {
	users: "该时间段内无新注册用户",
	threads: "该时间段内无新主题",
	posts: "该时间段内无新回复",
	attachments: "该时间段内无新附件",
};
const TAB_FETCHERS = {
	users: fetchRecentUsers,
	threads: fetchRecentThreads,
	posts: fetchRecentPosts,
	attachments: fetchRecentAttachments,
};
const PAGE_LIMIT = 20;
const BATCH_ACTIONS: BatchAction[] = [{ key: "delete", label: "批量删除", variant: "destructive" }];
const TIME_RANGE_OPTIONS = (Object.keys(TIME_RANGE_LABELS) as TimeRange[]).map((r) => ({
	value: r,
	label: TIME_RANGE_LABELS[r],
}));

export default function RecentPage() {
	return (
		<Suspense
			fallback={
				<div className="flex items-center justify-center py-20">
					<Loader
						className="h-6 w-6 text-basalt-muted-foreground"
						showLabel={false}
						showElapsed={false}
					/>
				</div>
			}
		>
			<RecentPageInner />
		</Suspense>
	);
}

function TrashIconButton({ onClick, label }: { onClick: () => void; label: string }) {
	return (
		<Button
			variant="ghost"
			size="icon"
			className="h-8 w-8 text-basalt-destructive hover:text-basalt-destructive"
			aria-label={label}
			title={label}
			onClick={onClick}
		>
			<Trash2 className="h-4 w-4" />
		</Button>
	);
}

function RecentPageInner() {
	const [timeRange, setTimeRange] = useState<TimeRange>("today");
	const [customStart, setCustomStart] = useState("");
	const [customEnd, setCustomEnd] = useState("");
	const [activeTab, setActiveTab] = useState<TabKey>("users");
	const [counts, setCounts] = useState<Record<TabKey, number | null>>({
		users: null,
		threads: null,
		posts: null,
		attachments: null,
	});
	const [data, setData] = useState<unknown[]>([]);
	const [pagination, setPagination] = useState<PaginationInfo>({
		page: 1,
		pages: 0,
		total: 0,
		limit: PAGE_LIMIT,
	});
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [selectedIds, setSelectedIds] = useState<Set<string | number>>(new Set());
	const [lightboxImages, setLightboxImages] = useState<AttachmentPreviewImage[]>([]);
	const [lightboxIndex, setLightboxIndex] = useState(-1);
	const confirm = useAdminConfirm();

	const bounds = useMemo(
		() => timeRangeToBounds(timeRange, customStart || undefined, customEnd || undefined),
		[timeRange, customStart, customEnd],
	);

	const fetchIdRef = useRef(0);
	const countBounds = useRef(bounds);

	const fetchTabData = useCallback(
		async (tab: TabKey, page: number) => {
			const id = ++fetchIdRef.current;
			if (countBounds.current !== bounds) {
				countBounds.current = bounds;
				setCounts({ users: null, threads: null, posts: null, attachments: null });
			}
			setLoading(true);
			setLoadError(null);
			setSelectedIds(new Set());
			try {
				const res = await TAB_FETCHERS[tab](bounds.min, bounds.max, page, PAGE_LIMIT);
				if (id !== fetchIdRef.current) return;
				setData(res.data);
				setCounts((prev) => ({ ...prev, [tab]: res.meta.total }));
				setPagination({
					page: res.meta.page,
					pages: res.meta.pages,
					total: res.meta.total,
					limit: res.meta.limit,
				});
			} catch (err) {
				if (id !== fetchIdRef.current) return;
				setLoadError(extractErrorMessage(err, "无法加载增量内容"));
				setData([]);
				setPagination({ page: 1, pages: 0, total: 0, limit: PAGE_LIMIT });
			} finally {
				if (id === fetchIdRef.current) setLoading(false);
			}
		},
		[bounds],
	);

	useEffect(() => {
		void fetchTabData(activeTab, 1);
	}, [fetchTabData, activeTab]);

	const handlePageChange = useCallback(
		(page: number) => void fetchTabData(activeTab, page),
		[fetchTabData, activeTab],
	);

	const confirmSingleDelete = useCallback(
		(endpoint: string, title: string, description: string) =>
			confirm.openConfirm({
				title,
				description,
				errorFallback: "删除失败",
				onConfirm: async () => {
					await apiClient.delete(endpoint);
					void fetchTabData(activeTab, pagination.page);
				},
			}),
		[confirm, fetchTabData, activeTab, pagination.page],
	);

	const handleBatchAction = useCallback(
		(key: string) => {
			const ids = Array.from(selectedIds).map(Number);
			if (key !== "delete" || ids.length === 0 || activeTab === "users") return;
			const entityLabel = TAB_LABELS[activeTab];
			confirm.openConfirm({
				title: `批量删除${entityLabel}`,
				description: `将永久删除选中的 ${ids.length} 个${entityLabel}，此操作不可撤销。请输入 ok 以确认。`,
				requireInput: "ok",
				errorFallback: "批量删除失败",
				onConfirm: async () => {
					await apiClient.post(`/api/admin/${activeTab}/batch-delete`, { ids });
					setSelectedIds(new Set());
					void fetchTabData(activeTab, pagination.page);
				},
			});
		},
		[selectedIds, activeTab, confirm, fetchTabData, pagination.page],
	);

	const handlePreviewAttachment = useCallback(
		(attachment: Attachment) => {
			const imageRows = (data as Attachment[]).filter((a) => a.isImage);
			const idx = imageRows.findIndex((a) => a.id === attachment.id);
			if (idx < 0) return;
			setLightboxImages(
				imageRows.map((a) => ({ src: getAttachmentUrl(a.filePath), alt: a.filename })),
			);
			setLightboxIndex(idx);
		},
		[data],
	);

	const columns = useMemo<ColumnDef<{ id: number }>[]>(() => {
		if (activeTab === "users") {
			return buildUserColumns({ variant: "compact" }) as unknown as ColumnDef<{ id: number }>[];
		}
		if (activeTab === "threads") {
			return [
				...buildThreadColumns({ variant: "compact" }),
				{
					key: "actions",
					header: "",
					cell: (row: Thread) => (
						<TrashIconButton
							label="删除主题"
							onClick={() =>
								confirmSingleDelete(
									`/api/admin/threads/${row.id}`,
									"删除主题",
									`删除主题「${contentToText(row.subject)}」及其所有回复？此操作不可撤销。`,
								)
							}
						/>
					),
					className: "w-auto whitespace-nowrap",
				},
			] as unknown as ColumnDef<{ id: number }>[];
		}
		if (activeTab === "posts") {
			return [
				...buildPostColumns(),
				{
					key: "actions",
					header: "",
					cell: (row: Post) => (
						<TrashIconButton
							label="删除回复"
							onClick={() =>
								confirmSingleDelete(
									`/api/admin/posts/${row.id}`,
									"删除回复",
									"确定删除此回复？此操作不可撤销。",
								)
							}
						/>
					),
					className: "w-auto whitespace-nowrap",
				},
			] as unknown as ColumnDef<{ id: number }>[];
		}
		return [
			...buildAttachmentColumns({ onPreview: handlePreviewAttachment }),
			{
				key: "actions",
				header: "",
				cell: (row: Attachment) => (
					<TrashIconButton
						label="删除附件"
						onClick={() =>
							confirmSingleDelete(
								`/api/admin/attachments/${row.id}`,
								"删除附件",
								`删除附件「${row.filename}」？此操作不可撤销。`,
							)
						}
					/>
				),
				className: "w-auto whitespace-nowrap",
			},
		] as unknown as ColumnDef<{ id: number }>[];
	}, [activeTab, confirmSingleDelete, handlePreviewAttachment]);

	const isSelectable = activeTab !== "users";

	return (
		<div className="space-y-4">
			<PageHeader
				title={
					<span className="flex items-center gap-2">
						<Activity aria-hidden="true" className="h-5 w-5 text-basalt-primary" />
						增量管理
					</span>
				}
				description={`${TIME_RANGE_LABELS[timeRange]}新增内容概览 · 快速查看用户、主题、回复与附件`}
			/>

			<LayerCard padding="sm" className="flex flex-wrap items-center gap-4">
				<SegmentControl
					value={timeRange}
					onValueChange={(value) => setTimeRange(value as TimeRange)}
					options={TIME_RANGE_OPTIONS}
					legend="时间范围"
				/>
				{timeRange === "custom" && (
					<div className="flex flex-wrap items-center gap-2">
						<Input
							type="date"
							aria-label="开始日期"
							value={customStart}
							onChange={(e) => setCustomStart(e.target.value)}
							className="w-36"
						/>
						<span className="text-xs text-basalt-muted-foreground">至</span>
						<Input
							type="date"
							aria-label="结束日期"
							value={customEnd}
							onChange={(e) => setCustomEnd(e.target.value)}
							className="w-36"
						/>
					</div>
				)}
			</LayerCard>

			<AdminMetrics
				label="所选时间范围概览"
				items={ALL_TABS.map((tab) => ({
					label: `新增${TAB_LABELS[tab]}`,
					value: counts[tab] ?? "—",
					icon: TAB_ICONS[tab],
					hint: TIME_RANGE_LABELS[timeRange],
				}))}
			/>

			{loadError && <AdminInlineMessage variant="error" text={loadError} />}

			<Tabs
				value={activeTab}
				onValueChange={(value) => {
					setActiveTab(value as TabKey);
					setSelectedIds(new Set());
				}}
				className="space-y-4"
			>
				<TabsList aria-label="选择内容类型" className="max-w-full overflow-x-auto">
					{ALL_TABS.map((tab) => {
						const Icon = TAB_ICONS[tab];
						return (
							<TabsTrigger key={tab} value={tab}>
								<Icon aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
								{`${TAB_LABELS[tab]} (${counts[tab] ?? "—"})`}
							</TabsTrigger>
						);
					})}
				</TabsList>

				{isSelectable && selectedIds.size > 0 && (
					<AdminBatchBar
						selectedCount={selectedIds.size}
						actions={BATCH_ACTIONS}
						onAction={handleBatchAction}
						onClear={() => setSelectedIds(new Set())}
					/>
				)}

				<TabsContent value={activeTab}>
					<LayerCard padding="none" className="overflow-hidden">
						<AdminDataTable
							columns={columns}
							data={data as { id: number }[]}
							getRowId={(row) => row.id}
							selectable={isSelectable}
							selectedIds={isSelectable ? selectedIds : undefined}
							onSelectionChange={isSelectable ? setSelectedIds : undefined}
							loading={loading}
							emptyMessage={TAB_EMPTY_MESSAGES[activeTab]}
						/>
						<AdminPagination pagination={pagination} onPageChange={handlePageChange} />
					</LayerCard>
				</TabsContent>
			</Tabs>

			<AdminConfirmDialog {...confirm.dialogProps} />

			<AttachmentLightbox
				open={lightboxIndex >= 0}
				images={lightboxImages}
				initialIndex={lightboxIndex}
				onClose={() => setLightboxIndex(-1)}
			/>
		</div>
	);
}
