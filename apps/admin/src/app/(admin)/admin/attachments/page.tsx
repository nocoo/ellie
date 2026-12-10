"use client";

import { getAttachmentThumbUrl, getAttachmentUrl } from "@ellie/shared";
import {
	Button,
	Checkbox,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
	LayerCard,
	SegmentControl,
} from "@nocoo/basalt";
import { Empty } from "@nocoo/basalt/components/empty";
import { Loader } from "@nocoo/basalt/components/loader";
import { PageHeader } from "@nocoo/basalt/components/page-header";
import {
	Download,
	ExternalLink,
	FileIcon,
	Grid3X3,
	HardDrive,
	ImageIcon,
	List,
	MoreHorizontal,
	Paperclip,
	Trash2,
} from "@nocoo/basalt/icons";
import Link from "next/link";
import { useCallback, useState } from "react";
import { twMerge as cn } from "tailwind-merge";
import { AdminBatchBar, type BatchAction } from "@/components/admin/admin-batch-bar";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminDataTable, type ColumnDef } from "@/components/admin/admin-data-table";
import { AdminFilters, type FilterDef } from "@/components/admin/admin-filters";
import { AdminInlineMessage } from "@/components/admin/admin-inline-message";
import { AdminMetrics } from "@/components/admin/admin-metrics";
import { AdminPagination } from "@/components/admin/admin-pagination";
import {
	AttachmentLightbox,
	type AttachmentPreviewImage,
} from "@/components/admin/attachment-lightbox";
import { buildAttachmentColumns } from "@/components/admin/columns/attachment-columns";
import { apiClient } from "@/lib/api-client";
import {
	type Attachment,
	batchDeleteAttachments,
	deleteAttachment,
	formatFileSize,
} from "@/viewmodels/admin/attachments";
import { useAdminConfirm, useAdminList } from "@/viewmodels/admin/use-admin-crud";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ViewMode = "grid" | "list";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const FILTERS: FilterDef[] = [
	{ key: "search", label: "搜索本页文件名...", type: "search" },
	{
		key: "isImage",
		label: "类型",
		type: "select",
		options: [
			{ value: "1", label: "图片" },
			{ value: "0", label: "其他文件" },
		],
	},
];

const BATCH_ACTIONS: BatchAction[] = [{ key: "delete", label: "批量删除", variant: "destructive" }];

// ---------------------------------------------------------------------------
// Grid item component
// ---------------------------------------------------------------------------

interface AttachmentGridItemProps {
	attachment: Attachment;
	selected: boolean;
	onSelect: (id: number, selected: boolean) => void;
	onPreview: () => void;
	onDelete: () => void;
}

function AttachmentGridItem({
	attachment,
	selected,
	onSelect,
	onPreview,
	onDelete,
}: AttachmentGridItemProps) {
	const imageUrl = attachment.isImage
		? attachment.hasThumb
			? getAttachmentThumbUrl(attachment.filePath)
			: getAttachmentUrl(attachment.filePath)
		: null;

	return (
		<LayerCard
			padding="none"
			className={cn(
				"group relative overflow-hidden transition-all",
				selected && "ring-2 ring-basalt-primary",
			)}
		>
			{/* Selection checkbox */}
			<div className="absolute top-2 left-2 z-10">
				<Checkbox
					checked={selected}
					aria-label={`选择附件 ${attachment.filename}`}
					onCheckedChange={(checked) => onSelect(attachment.id, !!checked)}
				/>
			</div>

			{imageUrl ? (
				<Button
					variant="ghost"
					className="relative aspect-[4/3] h-auto w-full overflow-hidden rounded-none p-0"
					aria-label={`预览 ${attachment.filename}`}
					onClick={onPreview}
				>
					<img
						src={imageUrl}
						alt={attachment.filename}
						className="h-full w-full object-cover transition-transform group-hover:scale-105"
						loading="lazy"
					/>
					<span className="absolute inset-0 flex items-center justify-center bg-black/30 text-sm font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
						点击预览
					</span>
				</Button>
			) : (
				<div className="flex aspect-[4/3] items-center justify-center">
					<FileIcon className="h-12 w-12 text-basalt-muted-foreground" />
				</div>
			)}

			{/* Info */}
			<div className="p-2.5 space-y-1.5">
				<p className="text-sm font-medium truncate" title={attachment.filename}>
					{attachment.filename}
				</p>
				<div className="flex items-center justify-between text-xs text-basalt-muted-foreground">
					<span>{formatFileSize(attachment.fileSize)}</span>
					<Link
						href={`/admin/threads/${attachment.threadId}`}
						className="hover:text-basalt-primary transition-colors"
						target="_blank"
					>
						#T{attachment.threadId}
					</Link>
				</div>
				<div className="flex items-center justify-between gap-2 text-[11px] text-basalt-muted-foreground">
					<span className="flex items-center gap-1">
						<Download aria-hidden="true" className="h-3 w-3" />
						{attachment.downloads ?? 0}
					</span>
					<span>{new Date(attachment.createdAt * 1000).toLocaleDateString()}</span>
				</div>
			</div>

			{/* Actions */}
			<div className="absolute top-2 right-2 z-10 opacity-100 sm:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<Button
							variant="secondary"
							size="icon"
							className="h-7 w-7"
							aria-label={`打开「${attachment.filename}」操作菜单`}
						>
							<MoreHorizontal className="h-4 w-4" />
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuItem
							onClick={() => window.open(getAttachmentUrl(attachment.filePath), "_blank")}
						>
							<ExternalLink className="h-4 w-4 mr-2" />
							打开
						</DropdownMenuItem>
						<DropdownMenuItem
							onClick={() => {
								const link = document.createElement("a");
								link.href = getAttachmentUrl(attachment.filePath);
								link.download = attachment.filename;
								link.click();
							}}
						>
							<Download className="h-4 w-4 mr-2" />
							下载
						</DropdownMenuItem>
						<DropdownMenuItem onClick={onDelete} className="text-basalt-destructive">
							<Trash2 className="h-4 w-4 mr-2" />
							删除
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
		</LayerCard>
	);
}

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

export default function AttachmentsPage() {
	const [viewMode, setViewMode] = useState<ViewMode>("grid");
	const [filters, setFilters] = useState<Record<string, string>>({
		search: "",
		isImage: "",
	});
	const [lightboxOpen, setLightboxOpen] = useState(false);
	const [lightboxIndex, setLightboxIndex] = useState(0);
	const confirm = useAdminConfirm();

	const fetchAttachments = useCallback(
		async (page: number, limit: number) => {
			const res = await apiClient.getList<Attachment>("/api/admin/attachments", {
				page,
				limit,
				isImage: filters.isImage || undefined,
			});
			let items = res.data ?? [];
			if (filters.search) {
				const q = filters.search.toLowerCase();
				items = items.filter((a) => a.filename.toLowerCase().includes(q));
			}
			return { data: items, meta: res.meta };
		},
		[filters.isImage, filters.search],
	);

	const {
		data,
		pagination,
		loading,
		error: loadError,
		selectedIds,
		setSelectedIds,
		clearSelection,
		fetchPage: handlePageChange,
		refresh,
	} = useAdminList(fetchAttachments, {
		limit: 100,
		clearSelectionOnFetch: true,
		errorFallback: "附件加载失败",
	});

	const handleFilterChange = useCallback((key: string, value: string) => {
		setFilters((prev) => ({ ...prev, [key]: value }));
	}, []);

	const handleClearFilters = useCallback(() => {
		setFilters({ search: "", isImage: "" });
	}, []);

	const handleSelect = useCallback(
		(id: number, selected: boolean) => {
			setSelectedIds((prev) => {
				const next = new Set(prev);
				if (selected) next.add(id);
				else next.delete(id);
				return next;
			});
		},
		[setSelectedIds],
	);

	const handleSelectAll = useCallback(() => {
		if (data.length > 0 && data.every((a) => selectedIds.has(a.id))) {
			clearSelection();
		} else {
			setSelectedIds(new Set(data.map((a) => a.id)));
		}
	}, [data, selectedIds, clearSelection, setSelectedIds]);

	const handleDelete = useCallback(
		(attachment: Attachment) =>
			confirm.openConfirm({
				title: "删除附件",
				description: `确定删除「${attachment.filename}」？此操作不可撤销。`,
				errorFallback: "删除附件失败",
				onConfirm: async () => {
					await deleteAttachment(attachment.id);
					void refresh();
				},
			}),
		[confirm, refresh],
	);

	const handleBatchAction = useCallback(
		(key: string) => {
			const ids = Array.from(selectedIds).map(Number);
			if (key !== "delete" || ids.length === 0) return;
			confirm.openConfirm({
				title: "批量删除附件",
				description: `将永久删除选中的 ${ids.length} 个附件。请输入 ok 以确认。`,
				requireInput: "ok",
				errorFallback: "批量删除附件失败",
				onConfirm: async () => {
					await batchDeleteAttachments(ids);
					clearSelection();
					void refresh();
				},
			});
		},
		[selectedIds, confirm, clearSelection, refresh],
	);

	const handlePreview = useCallback(
		(attachment: Attachment) => {
			// Find index among image attachments
			const imageAttachments = data.filter((a) => a.isImage);
			const index = imageAttachments.findIndex((a) => a.id === attachment.id);
			if (index >= 0) {
				setLightboxIndex(index);
				setLightboxOpen(true);
			}
		},
		[data],
	);

	// -----------------------------------------------------------------------
	// Lightbox images
	// -----------------------------------------------------------------------

	const lightboxImages: AttachmentPreviewImage[] = data
		.filter((a) => a.isImage)
		.map((a) => ({
			src: getAttachmentUrl(a.filePath),
			alt: a.filename,
			title: a.filename,
		}));

	// -----------------------------------------------------------------------
	// Stats
	// -----------------------------------------------------------------------

	const stats = {
		total: pagination.total,
		bytes: data.reduce((n, a) => n + a.fileSize, 0),
		downloads: data.reduce((n, a) => n + (a.downloads ?? 0), 0),
		images: data.filter((a) => a.isImage).length,
		files: data.filter((a) => !a.isImage).length,
	};

	const columns: ColumnDef<Attachment>[] = [
		...buildAttachmentColumns({ onPreview: handlePreview }),
		{
			key: "actions",
			header: "操作",
			className: "w-auto text-right",
			cell: (row) => (
				<div className="flex items-center justify-end gap-1">
					<Button
						variant="ghost"
						size="icon"
						className="h-8 w-8"
						aria-label={`打开 ${row.filename}`}
						onClick={() =>
							window.open(getAttachmentUrl(row.filePath), "_blank", "noopener,noreferrer")
						}
					>
						<ExternalLink className="h-4 w-4" />
					</Button>
					<Button
						variant="ghost"
						size="icon"
						className="h-8 w-8"
						aria-label={`下载 ${row.filename}`}
						onClick={() => {
							const link = document.createElement("a");
							link.href = getAttachmentUrl(row.filePath);
							link.download = row.filename;
							link.click();
						}}
					>
						<Download className="h-4 w-4" />
					</Button>
					<Button
						variant="ghost"
						size="icon"
						className="h-8 w-8 text-basalt-destructive"
						aria-label={`删除 ${row.filename}`}
						onClick={() => handleDelete(row)}
					>
						<Trash2 className="h-4 w-4" />
					</Button>
				</div>
			),
		},
	];

	// -----------------------------------------------------------------------
	// Render
	// -----------------------------------------------------------------------

	return (
		<div className="space-y-4">
			<PageHeader
				title={
					<span className="flex items-center gap-2">
						<Paperclip aria-hidden="true" className="h-5 w-5 text-basalt-primary" />
						附件管理
					</span>
				}
				description="图片与文件资源、存储体积和下载使用情况"
				actions={
					<SegmentControl
						legend="视图"
						className="[&>legend]:sr-only"
						value={viewMode}
						onValueChange={(value) => setViewMode(value as "grid" | "list")}
						options={[
							{
								value: "grid",
								label: (
									<>
										<Grid3X3 className="h-4 w-4" />
										<span className="sr-only">网格视图</span>
									</>
								),
							},
							{
								value: "list",
								label: (
									<>
										<List className="h-4 w-4" />
										<span className="sr-only">列表视图</span>
									</>
								),
							},
						]}
					/>
				}
			/>

			<AdminMetrics
				items={[
					{
						label: "类型筛选结果",
						value: loading || loadError ? "—" : stats.total,
						icon: Paperclip,
						hint: "全部页 · 文件名仅筛选本页",
					},
					{
						label: "本页图片 / 文件",
						value: loading || loadError ? "—" : `${stats.images} / ${stats.files}`,
						icon: ImageIcon,
						hint: `本页显示 ${data.length} 个附件`,
					},
					{
						label: "本页存储体积",
						value: loading || loadError ? "—" : formatFileSize(stats.bytes),
						icon: HardDrive,
						hint: "显示的附件原文件大小之和",
					},
					{
						label: "本页累计下载",
						value: loading || loadError ? "—" : stats.downloads,
						icon: Download,
						hint: "显示的附件下载次数之和",
					},
				]}
			/>
			{loadError && <AdminInlineMessage variant="error" text={loadError} />}
			{/* Filters */}
			<AdminFilters
				filters={FILTERS}
				values={filters}
				onFilterChange={handleFilterChange}
				onClearAll={handleClearFilters}
			/>

			{/* Content */}
			<LayerCard padding="none" className="overflow-hidden">
				{/* Select all header */}
				{!loading && viewMode === "grid" && data.length > 0 && (
					<LayerCard.Header className="items-center justify-start gap-3">
						<Checkbox
							aria-label="全选附件"
							checked={
								data.every((a) => selectedIds.has(a.id))
									? true
									: selectedIds.size > 0
										? "indeterminate"
										: false
							}
							onCheckedChange={handleSelectAll}
						/>
						<span className="text-sm text-basalt-muted-foreground">
							{selectedIds.size > 0 ? `已选择 ${selectedIds.size} 项` : `共 ${data.length} 项`}
						</span>
					</LayerCard.Header>
				)}
				<LayerCard.Well className="overflow-x-auto p-0">
					{/* Loading */}
					{loading && (
						<div role="status" className="flex items-center justify-center gap-2 py-12">
							<Loader size={16} showLabel={false} showElapsed={false} />
							<span className="text-sm text-basalt-muted-foreground">加载中...</span>
						</div>
					)}

					{/* Empty state */}
					{!loading && data.length === 0 && (
						<Empty title="暂无附件" icon={<ImageIcon aria-hidden="true" />} className="py-12" />
					)}

					{/* Grid view */}
					{!loading && data.length > 0 && viewMode === "grid" && (
						<div className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
							{data.map((attachment) => (
								<AttachmentGridItem
									key={attachment.id}
									attachment={attachment}
									selected={selectedIds.has(attachment.id)}
									onSelect={handleSelect}
									onPreview={() => handlePreview(attachment)}
									onDelete={() => handleDelete(attachment)}
								/>
							))}
						</div>
					)}

					{/* List view */}
					{!loading && data.length > 0 && viewMode === "list" && (
						<AdminDataTable
							label="附件列表"
							columns={columns}
							data={data}
							getRowId={(a) => a.id}
							selectable
							selectedIds={selectedIds}
							onSelectionChange={setSelectedIds}
						/>
					)}

					{/* Pagination */}
				</LayerCard.Well>
				<LayerCard.Footer>
					<AdminPagination pagination={pagination} onPageChange={handlePageChange} />
				</LayerCard.Footer>
			</LayerCard>

			<AdminBatchBar
				selectedCount={selectedIds.size}
				actions={BATCH_ACTIONS}
				onAction={handleBatchAction}
				onClear={clearSelection}
			/>

			<AttachmentLightbox
				images={lightboxImages}
				initialIndex={lightboxIndex}
				open={lightboxOpen}
				onClose={() => setLightboxOpen(false)}
			/>

			<AdminConfirmDialog {...confirm.dialogProps} />
		</div>
	);
}
