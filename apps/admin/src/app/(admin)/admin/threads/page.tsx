"use client";

import { contentToText } from "@ellie/shared/content";
import { Button, LayerCard } from "@nocoo/basalt";
import { Loader } from "@nocoo/basalt/components/loader";
import { PageHeader } from "@nocoo/basalt/components/page-header";
import {
	Eye,
	Lock,
	MessageSquare,
	MessagesSquare,
	Pencil,
	Star,
	Trash2,
	Unlock,
} from "@nocoo/basalt/icons";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { AdminBatchBar, type BatchAction } from "@/components/admin/admin-batch-bar";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminDataTable, type ColumnDef } from "@/components/admin/admin-data-table";
import { AdminFilters, type FilterDef } from "@/components/admin/admin-filters";
import { AdminInlineMessage } from "@/components/admin/admin-inline-message";
import { AdminMetrics } from "@/components/admin/admin-metrics";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { buildThreadColumns } from "@/components/admin/columns/thread-columns";
import { ThreadBatchMoveDialog } from "@/components/admin/thread-batch-move-dialog";
import { ThreadEditDialog } from "@/components/admin/thread-edit-dialog";
import { extractErrorMessage } from "@/lib/admin-error";
import { type Forum, fetchForums } from "@/viewmodels/admin/forums";
import {
	batchDeleteThreads,
	batchMoveThreads,
	buildThreadsListQuery,
	deleteThread,
	emptyThreadsListFilters,
	fetchThreads,
	forumNameById,
	parseThreadsListQuery,
	type Thread,
	type ThreadUpdate,
	updateThread,
} from "@/viewmodels/admin/threads";
import {
	useAdminConfirm,
	useAdminList,
	useDialogMutation,
} from "@/viewmodels/admin/use-admin-crud";

// ---------------------------------------------------------------------------
// Filter definitions
// ---------------------------------------------------------------------------
//
// Phase H.2 added two more filters:
//   - `authorName` (search, like) — mirrors the worker `like` filter on
//     `author_name`. We use a search input because most operators only
//     remember a fragment of the username.
//   - `forumId` (select, exact) — sourced from `fetchForums()` so the
//     operator can scope the list to a single forum / sub. Groups are
//     dropped because threads cannot live in groups.

// Build the FILTERS array given the loaded forum list. `forums = []` produces
// only the static filters, so the page can render before the forum fetch
// resolves without flashing an empty select.
function buildFilters(forums: Forum[]): FilterDef[] {
	const forumOpts = forums
		.filter((f) => f.type !== "group")
		.slice()
		.sort((a, b) => {
			if (a.parentId !== b.parentId) return a.parentId - b.parentId;
			return a.displayOrder - b.displayOrder;
		})
		.map((f) => ({
			value: String(f.id),
			label: `${f.type === "sub" ? "  └ " : ""}${f.name}`,
		}));
	return [
		{ key: "search", label: "标题包含（先选版块或作者）", type: "search" },
		{ key: "authorName", label: "作者完整用户名...", type: "search" },
		{
			key: "forumId",
			label: "所在版块",
			type: "select",
			placeholder: "全部版块",
			options: forumOpts,
		},
		{
			key: "sticky",
			label: "置顶状态",
			type: "select",
			options: [
				{ value: "0", label: "未置顶" },
				{ value: "1", label: "版块置顶" },
				{ value: "2", label: "全局置顶" },
				{ value: "3", label: "分类置顶" },
			],
		},
		{
			key: "digest",
			label: "精华状态",
			type: "select",
			options: [
				{ value: "0", label: "非精华" },
				{ value: "1", label: "精华 I" },
				{ value: "2", label: "精华 II" },
				{ value: "3", label: "精华 III" },
			],
		},
		{
			key: "closed",
			label: "锁定状态",
			type: "select",
			options: [
				{ value: "0", label: "开放" },
				{ value: "1", label: "已锁定" },
			],
		},
		{
			key: "highlighted",
			label: "高亮状态",
			type: "select",
			options: [
				{ value: "0", label: "未高亮" },
				{ value: "1", label: "已高亮" },
			],
		},
	];
}

const BATCH_ACTIONS: BatchAction[] = [
	{ key: "move", label: "批量移动" },
	// Batch H2 of task #15 — typed-confirm `ok` is wired below in
	// handleBatchAction so a misclick on this destructive action cannot
	// pull the trigger by itself.
	{ key: "delete", label: "批量删除", variant: "destructive" },
];

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

export default function ThreadsPage() {
	// Phase H.3.2 — `ThreadsPageInner` uses `useSearchParams()`, which in
	// Next App Router REQUIRES a Suspense boundary in any ancestor. Without
	// it, `next build` would fail with "useSearchParams() should be wrapped
	// in a suspense boundary at /admin/threads". Wrapping here keeps the
	// constraint local to this page rather than forcing every parent layout
	// to opt-in.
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
			<ThreadsPageInner />
		</Suspense>
	);
}

function ThreadsPageInner() {
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();

	const [filters, setFilters] = useState<Record<string, string>>(() => ({
		...emptyThreadsListFilters(),
		...parseThreadsListQuery(searchParams),
	}));
	const [forums, setForums] = useState<Forum[]>([]);
	const [editThread, setEditThread] = useState<Thread | null>(null);
	const editMutation = useDialogMutation();
	const moveMutation = useDialogMutation();
	const confirm = useAdminConfirm();
	const [pageMessage, setPageMessage] = useState<{
		type: "success" | "error";
		text: string;
	} | null>(null);
	const [moveDialogOpen, setMoveDialogOpen] = useState(false);

	const fetchThreadsList = useCallback(
		(page: number, limit: number) =>
			fetchThreads({
				page,
				limit,
				subject: filters.search || undefined,
				authorName: filters.authorName || undefined,
				forumId: filters.forumId ? Number(filters.forumId) : undefined,
				sticky: filters.sticky ? Number(filters.sticky) : undefined,
				digest: filters.digest ? Number(filters.digest) : undefined,
				closed: filters.closed ? Number(filters.closed) : undefined,
				highlighted: filters.highlighted === "1" ? 1 : filters.highlighted === "0" ? 0 : undefined,
			}),
		[filters],
	);

	const {
		data,
		pagination,
		loading,
		error: listError,
		selectedIds,
		setSelectedIds,
		clearSelection,
		fetchPage: handlePageChange,
		refresh,
	} = useAdminList(fetchThreadsList, { limit: 100, errorFallback: "查询主题失败" });

	useEffect(() => {
		let cancelled = false;
		fetchForums()
			.then((res) => {
				if (!cancelled) setForums(res.data ?? []);
			})
			.catch(() => {
				if (!cancelled) setForums([]);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const filterDefs = useMemo(() => buildFilters(forums), [forums]);

	const syncFiltersToUrl = useCallback(
		(next: Record<string, string>) => {
			const qs = new URLSearchParams(buildThreadsListQuery(next)).toString();
			router.replace(qs ? `${pathname}?${qs}` : pathname);
		},
		[router, pathname],
	);

	const handleFilterChange = useCallback(
		(key: string, value: string) => {
			setFilters((prev) => {
				const next = { ...prev, [key]: value };
				syncFiltersToUrl(next);
				return next;
			});
		},
		[syncFiltersToUrl],
	);

	const handleClearFilters = useCallback(() => {
		const next = emptyThreadsListFilters();
		setFilters(next);
		syncFiltersToUrl(next);
	}, [syncFiltersToUrl]);

	const handleEditSave = useCallback(
		async (id: number, update: ThreadUpdate) => {
			if (await editMutation.run(() => updateThread(id, update).then(() => {}), "保存主题失败")) {
				setEditThread(null);
				void refresh();
			}
		},
		[editMutation, refresh],
	);

	const handleDelete = useCallback(
		(thread: Thread) =>
			confirm.openConfirm({
				title: "删除主题",
				description: `删除主题「${contentToText(thread.subject)}」及其所有回复？此操作不可撤销。`,
				errorFallback: "删除主题失败",
				onConfirm: async () => {
					await deleteThread(thread.id);
					void refresh();
				},
			}),
		[confirm, refresh],
	);

	const handleToggleClose = useCallback(
		async (thread: Thread) => {
			setPageMessage(null);
			const next = thread.closed ? 0 : 1;
			try {
				await updateThread(thread.id, { closed: next });
				void refresh();
				setPageMessage({
					type: "success",
					text:
						next === 1
							? `已锁定「${contentToText(thread.subject)}」`
							: `已解锁「${contentToText(thread.subject)}」`,
				});
			} catch (err) {
				setPageMessage({
					type: "error",
					text: extractErrorMessage(err, "切换主题锁定状态失败"),
				});
			}
		},
		[refresh],
	);

	const handleBatchAction = useCallback(
		(key: string) => {
			const ids = Array.from(selectedIds).map(Number);
			if (ids.length === 0) return;
			if (key === "delete") {
				confirm.openConfirm({
					title: "批量删除主题",
					description: `将永久删除选中的 ${ids.length} 个主题及其全部回复，此操作不可撤销。请输入 ok 以确认。`,
					requireInput: "ok",
					errorFallback: "批量删除主题失败",
					onConfirm: async () => {
						const result = await batchDeleteThreads(ids);
						clearSelection();
						void refresh();
						setPageMessage({ type: "success", text: `已删除 ${result.count} 个主题` });
					},
				});
				return;
			}
			if (key === "move") {
				moveMutation.clearError();
				setMoveDialogOpen(true);
			}
		},
		[selectedIds, confirm, clearSelection, refresh, moveMutation],
	);

	const handleMoveConfirm = useCallback(
		async (forumId: number) => {
			const ids = Array.from(selectedIds).map(Number);
			if (ids.length === 0) {
				moveMutation.setError("未选择任何主题");
				return;
			}
			let movedCount = 0;
			const ok = await moveMutation.run(async () => {
				const result = await batchMoveThreads(ids, forumId);
				movedCount = result.count;
			}, "批量移动主题失败");
			if (ok) {
				setMoveDialogOpen(false);
				clearSelection();
				void refresh();
				setPageMessage({ type: "success", text: `已移动 ${movedCount} 个主题到目标版块` });
			}
		},
		[selectedIds, moveMutation, clearSelection, refresh],
	);

	const columns: ColumnDef<Thread>[] = [
		...buildThreadColumns({
			variant: "full",
			forumNameById: (id: number) => forumNameById(forums, id),
		}),
		{
			key: "actions",
			header: "",
			cell: (row) => {
				const subject = contentToText(row.subject);
				return (
					<div className="flex items-center justify-end gap-1">
						<Button
							variant="ghost"
							size="icon"
							className="h-8 w-8"
							aria-label={`编辑主题「${subject}」`}
							title={`编辑主题「${subject}」`}
							onClick={() => setEditThread(row)}
						>
							<Pencil className="h-4 w-4" />
						</Button>
						<Button
							variant="ghost"
							size="icon"
							className="h-8 w-8"
							aria-label={row.closed ? `解锁主题「${subject}」` : `锁定主题「${subject}」`}
							title={row.closed ? `解锁主题「${subject}」` : `锁定主题「${subject}」`}
							onClick={() => handleToggleClose(row)}
						>
							{row.closed ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
						</Button>
						<Button
							variant="ghost"
							size="icon"
							className="h-8 w-8 text-basalt-destructive hover:text-basalt-destructive focus-visible:text-basalt-destructive"
							aria-label={`删除主题「${subject}」`}
							title={`删除主题「${subject}」`}
							onClick={() => handleDelete(row)}
						>
							<Trash2 className="h-4 w-4" />
						</Button>
					</div>
				);
			},
			className: "w-auto whitespace-nowrap",
		},
	];

	return (
		<div className="space-y-4">
			<PageHeader
				title={
					<span className="flex items-center gap-2">
						<MessagesSquare aria-hidden="true" className="h-5 w-5 text-basalt-primary" />
						主题
					</span>
				}
				description="浏览内容表现，管理版块归属与发布状态"
			/>
			<AdminMetrics
				items={[
					{
						label: "筛选结果",
						value: loading ? "—" : pagination.total,
						icon: MessagesSquare,
						hint: "当前条件下的全部主题",
					},
					{
						label: "本页累计浏览",
						value: loading ? "—" : data.reduce((n, t) => n + (t.views ?? 0), 0),
						icon: Eye,
						hint: `本页 ${data.length} 个主题`,
					},
					{
						label: "本页累计回复",
						value: loading ? "—" : data.reduce((n, t) => n + (t.replies ?? 0), 0),
						icon: MessageSquare,
						hint: `${data.filter((t) => t.replies > 0).length} 个主题收到回复`,
					},
					{
						label: "本页精选主题",
						value: loading ? "—" : data.filter((t) => t.digest > 0).length,
						icon: Star,
						hint: `${data.filter((t) => t.sticky > 0).length} 个置顶 · ${data.filter((t) => t.closed > 0).length} 个锁定`,
					},
				]}
			/>
			<LayerCard padding="sm">
				<AdminFilters
					filters={filterDefs}
					values={filters}
					onFilterChange={handleFilterChange}
					onClearAll={handleClearFilters}
				/>
			</LayerCard>

			{listError && <AdminInlineMessage variant="error" text={listError} />}

			{pageMessage && <AdminInlineMessage variant={pageMessage.type} text={pageMessage.text} />}

			<LayerCard padding="none" className="overflow-hidden">
				<AdminDataTable
					label="主题列表"
					columns={columns}
					data={data}
					getRowId={(r) => r.id}
					selectable
					selectedIds={selectedIds}
					onSelectionChange={setSelectedIds}
					loading={loading}
					emptyMessage="暂无主题"
				/>
				<AdminPagination pagination={pagination} onPageChange={handlePageChange} />
			</LayerCard>

			<AdminBatchBar
				selectedCount={selectedIds.size}
				actions={BATCH_ACTIONS}
				onAction={handleBatchAction}
				onClear={clearSelection}
			/>

			<ThreadEditDialog
				open={editThread !== null}
				onOpenChange={(open) => {
					if (!open) {
						setEditThread(null);
						editMutation.clearError();
					}
				}}
				thread={editThread}
				loading={editMutation.loading}
				error={editMutation.error}
				onSave={handleEditSave}
			/>

			<AdminConfirmDialog {...confirm.dialogProps} />

			<ThreadBatchMoveDialog
				open={moveDialogOpen}
				onOpenChange={(open) => {
					setMoveDialogOpen(open);
					if (!open) moveMutation.clearError();
				}}
				selectedCount={selectedIds.size}
				loading={moveMutation.loading}
				error={moveMutation.error}
				onConfirm={handleMoveConfirm}
			/>
		</div>
	);
}
