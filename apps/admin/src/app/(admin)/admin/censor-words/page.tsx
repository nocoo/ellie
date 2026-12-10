"use client";

import {
	Badge,
	Button,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
	LayerCard,
} from "@nocoo/basalt";
import { PageHeader } from "@nocoo/basalt/components/page-header";
import { Textarea } from "@nocoo/basalt/components/textarea";
import {
	Eraser,
	FlaskConical,
	ListFilter,
	MoreHorizontal,
	Pencil,
	Plus,
	Replace,
	ShieldBan,
	Trash2,
} from "@nocoo/basalt/icons";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AdminBatchBar, type BatchAction } from "@/components/admin/admin-batch-bar";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminDataTable, type ColumnDef } from "@/components/admin/admin-data-table";
import { AdminFilters, type FilterDef } from "@/components/admin/admin-filters";
import { AdminMetrics } from "@/components/admin/admin-metrics";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { CensorWordCreateDialog } from "@/components/admin/censor-word-create-dialog";
import { apiClient } from "@/lib/api-client";
import { censorActionVariant } from "@/viewmodels/admin/badges";
import {
	actionLabel,
	batchDeleteCensorWords,
	type CensorWord,
	type CensorWordCreate,
	type CensorWordUpdate,
	createCensorWord,
	deleteCensorWord,
	replacementDisplay,
	type TestContentResult,
	updateCensorWord,
} from "@/viewmodels/admin/censor-words";
import {
	useAdminConfirm,
	useAdminList,
	useDialogMutation,
} from "@/viewmodels/admin/use-admin-crud";

// ---------------------------------------------------------------------------
// Filter definitions
// ---------------------------------------------------------------------------

const FILTERS: FilterDef[] = [{ key: "search", label: "搜索敏感词...", type: "search" }];

const BATCH_ACTIONS: BatchAction[] = [{ key: "delete", label: "批量删除", variant: "destructive" }];

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

export default function CensorWordsPage() {
	const [filters, setFilters] = useState<Record<string, string>>({ search: "" });
	const [createDialogOpen, setCreateDialogOpen] = useState(false);
	const [editWord, setEditWord] = useState<CensorWord | null>(null);
	const dialogMutation = useDialogMutation();
	const confirm = useAdminConfirm();

	const [testInput, setTestInput] = useState("");
	const [testResult, setTestResult] = useState<TestContentResult | null>(null);
	const [testLoading, setTestLoading] = useState(false);

	useEffect(() => {
		if (createDialogOpen || editWord) dialogMutation.clearError();
	}, [createDialogOpen, editWord, dialogMutation.clearError]);

	const fetchCensorWords = useCallback(
		(page: number, limit: number) =>
			apiClient.getList<CensorWord>("/api/admin/censor-words", {
				page,
				limit,
				find: filters.search || undefined,
			}),
		[filters.search],
	);

	const {
		data,
		pagination,
		loading,
		selectedIds,
		setSelectedIds,
		clearSelection,
		fetchPage: handlePageChange,
		refresh,
	} = useAdminList(fetchCensorWords);

	const handleFilterChange = useCallback((key: string, value: string) => {
		setFilters((prev) => ({ ...prev, [key]: value }));
	}, []);

	const handleClearFilters = useCallback(() => {
		setFilters({ search: "" });
	}, []);

	const handleCreate = useCallback(
		async (payload: CensorWordCreate) => {
			if (
				await dialogMutation.run(() => createCensorWord(payload).then(() => {}), "创建敏感词失败")
			) {
				setCreateDialogOpen(false);
				void refresh();
			}
		},
		[dialogMutation, refresh],
	);

	const handleEditSave = useCallback(
		async (id: number, payload: CensorWordUpdate) => {
			if (
				await dialogMutation.run(
					() => updateCensorWord(id, payload).then(() => {}),
					"保存敏感词失败",
				)
			) {
				setEditWord(null);
				void refresh();
			}
		},
		[dialogMutation, refresh],
	);

	const handleDelete = useCallback(
		(cw: CensorWord) =>
			confirm.openConfirm({
				title: "删除敏感词",
				description: `删除敏感词「${cw.find}」？此操作不可撤销。`,
				errorFallback: "删除失败，请重试",
				onConfirm: async () => {
					await deleteCensorWord(cw.id);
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
				title: "批量删除敏感词",
				description: `将删除选中的 ${ids.length} 条敏感词规则，此操作不可撤销。`,
				errorFallback: "批量删除失败，请重试",
				onConfirm: async () => {
					await batchDeleteCensorWords(ids);
					clearSelection();
					void refresh();
				},
			});
		},
		[selectedIds, confirm, clearSelection, refresh],
	);

	const handleTestContent = useCallback(async () => {
		if (!testInput.trim()) return;
		setTestLoading(true);
		setTestResult(null);
		try {
			const res = await apiClient.post<TestContentResult>("/api/admin/censor-words/test", {
				content: testInput,
			});
			setTestResult(res.data ?? null);
		} catch {
			// Preserve previous silent behavior on non-OK response
		} finally {
			setTestLoading(false);
		}
	}, [testInput]);

	const columns: ColumnDef<CensorWord>[] = [
		{
			key: "find",
			header: "词语",
			cell: (row) => (
				<span className="block max-w-56 truncate font-medium" title={row.find}>
					{row.find}
				</span>
			),
		},
		{
			key: "replacement",
			header: "替换内容",
			cell: (row) => (
				<span
					className="block max-w-56 truncate text-basalt-muted-foreground"
					title={row.action === "ban" ? "不适用" : replacementDisplay(row.replacement)}
				>
					{row.action === "ban" ? "—" : replacementDisplay(row.replacement)}
				</span>
			),
		},
		{
			key: "action",
			header: "动作",
			cell: (row) => (
				<Badge tone={censorActionVariant(row.action)}>{actionLabel(row.action)}</Badge>
			),
		},
		{
			key: "admin",
			header: "创建者",
			cell: (row) =>
				row.adminId > 0 ? (
					<Link
						href={`/admin/users/${row.adminId}`}
						className="text-basalt-primary hover:underline"
					>
						{row.adminName || `UID ${row.adminId}`}
					</Link>
				) : (
					row.adminName || "—"
				),
		},
		{
			key: "createdAt",
			header: "创建时间",
			cell: (row) => new Date(row.createdAt * 1000).toLocaleDateString(),
		},
		{
			key: "actions",
			header: "",
			cell: (row) => (
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<Button
							variant="ghost"
							size="icon"
							className="h-8 w-8"
							aria-label={`敏感词 ${row.find} 操作`}
						>
							<MoreHorizontal className="h-4 w-4" />
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuItem onClick={() => setEditWord(row)}>
							<Pencil className="mr-2 h-4 w-4" />
							编辑
						</DropdownMenuItem>
						<DropdownMenuItem onClick={() => handleDelete(row)} className="text-basalt-destructive">
							<Trash2 className="mr-2 h-4 w-4" />
							删除
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			),
			className: "w-10",
		},
	];

	return (
		<div className="space-y-4">
			<PageHeader
				title={
					<span className="flex items-center gap-2">
						<ListFilter aria-hidden="true" className="h-5 w-5 text-basalt-primary" />
						敏感词
					</span>
				}
				description="管理敏感词过滤规则"
				actions={
					<Button size="sm" onClick={() => setCreateDialogOpen(true)}>
						<Plus className="mr-2 h-4 w-4" />
						添加敏感词
					</Button>
				}
			/>
			<AdminMetrics
				items={[
					{
						label: "筛选结果",
						value: loading ? "—" : pagination.total,
						icon: ListFilter,
						hint: "当前条件下的全部规则",
					},
					{
						label: "本页禁止发布",
						value: loading ? "—" : data.filter((r) => r.action === "ban").length,
						icon: ShieldBan,
					},
					{
						label: "本页内容替换",
						value: loading ? "—" : data.filter((r) => r.action === "replace").length,
						icon: Replace,
					},
					{
						label: "本页删除匹配内容",
						value: loading
							? "—"
							: data.filter((r) => r.action === "replace" && r.replacement === "").length,
						icon: Eraser,
						hint: "替换为空文本的规则",
					},
				]}
			/>

			<AdminFilters
				filters={FILTERS}
				values={filters}
				onFilterChange={handleFilterChange}
				onClearAll={handleClearFilters}
			/>

			<LayerCard padding="none" className="overflow-hidden">
				<AdminDataTable
					label="敏感词列表"
					columns={columns}
					data={data}
					getRowId={(r) => r.id}
					selectable
					selectedIds={selectedIds}
					onSelectionChange={setSelectedIds}
					loading={loading}
					emptyMessage="暂无敏感词"
				/>
				<AdminPagination pagination={pagination} onPageChange={handlePageChange} />
			</LayerCard>

			<AdminBatchBar
				selectedCount={selectedIds.size}
				actions={BATCH_ACTIONS}
				onAction={handleBatchAction}
				onClear={() => setSelectedIds(new Set())}
			/>

			{/* Content Test Tool */}
			<LayerCard padding="none" className="p-4">
				<h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-basalt-foreground">
					<FlaskConical aria-hidden="true" className="h-4 w-4 text-basalt-primary" />
					内容测试
				</h2>
				<p className="mb-3 text-sm text-basalt-muted-foreground">
					测试内容将如何被当前敏感词列表过滤。
				</p>
				<div className="grid gap-4 lg:grid-cols-2">
					<div className="flex min-w-0 flex-col gap-3">
						<Textarea
							className="min-h-28 flex-1"
							aria-label="要测试的内容"
							value={testInput}
							onChange={(e) => setTestInput(e.target.value)}
							placeholder="输入要测试的内容..."
							rows={3}
						/>
						<Button onClick={handleTestContent} disabled={testLoading || !testInput.trim()}>
							<FlaskConical aria-hidden="true" className="mr-2 h-4 w-4" />
							{testLoading ? "测试中..." : "测试"}
						</Button>
					</div>
					{!testResult && (
						<div className="flex items-center rounded-lg border border-dashed border-basalt-border p-4 text-sm text-basalt-muted-foreground">
							输入内容并测试后，这里显示过滤结果与命中词语。
						</div>
					)}
					{testResult && (
						<LayerCard padding="none" className="min-w-0 space-y-2 break-words p-4 text-sm">
							<p className="mb-1">
								<span className="font-medium">过滤结果:</span> {testResult.censored}
							</p>
							{testResult.matches.length > 0 && (
								<p className="text-basalt-muted-foreground">
									<span className="font-medium">匹配词语:</span> {testResult.matches.join(", ")}
								</p>
							)}
						</LayerCard>
					)}
				</div>
			</LayerCard>

			<CensorWordCreateDialog
				open={createDialogOpen || editWord !== null}
				onOpenChange={(open) => {
					if (!open) {
						setCreateDialogOpen(false);
						setEditWord(null);
					}
				}}
				censorWord={editWord}
				loading={dialogMutation.loading}
				error={dialogMutation.error}
				onSave={handleCreate}
				onUpdate={handleEditSave}
			/>

			<AdminConfirmDialog {...confirm.dialogProps} />
		</div>
	);
}
