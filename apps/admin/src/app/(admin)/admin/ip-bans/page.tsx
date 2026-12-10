"use client";

import {
	Badge,
	Button,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
	Input,
	LayerCard,
} from "@nocoo/basalt";
import { PageHeader } from "@nocoo/basalt/components/page-header";
import {
	Clock3,
	Infinity as InfinityIcon,
	MoreHorizontal,
	Pencil,
	Plus,
	ScanLine,
	Search,
	ShieldBan,
	ShieldCheck,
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
import { IpBanCreateDialog } from "@/components/admin/ip-ban-create-dialog";
import { IpLookupInline } from "@/components/admin/ip-lookup-inline";
import { apiClient } from "@/lib/api-client";
import { ipBanExpiryVariant, ipBanStateVariant } from "@/viewmodels/admin/badges";
import type { IpBan, IpBanCreate, IpBanUpdate, IpCheckResult } from "@/viewmodels/admin/ip-bans";
import {
	batchDeleteIpBans,
	createIpBan,
	deleteIpBan,
	formatExpiry,
	updateIpBan,
} from "@/viewmodels/admin/ip-bans";
import {
	useAdminConfirm,
	useAdminList,
	useDialogMutation,
} from "@/viewmodels/admin/use-admin-crud";

// ---------------------------------------------------------------------------
// Filter definitions
// ---------------------------------------------------------------------------

const FILTERS: FilterDef[] = [{ key: "ip", label: "搜索 IP...", type: "search" }];

const BATCH_ACTIONS: BatchAction[] = [{ key: "delete", label: "批量删除", variant: "destructive" }];

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

export default function IpBansPage() {
	const [filters, setFilters] = useState<Record<string, string>>({ ip: "" });
	const [createDialogOpen, setCreateDialogOpen] = useState(false);
	const [editBan, setEditBan] = useState<IpBan | null>(null);
	const dialogMutation = useDialogMutation();
	const confirm = useAdminConfirm();

	const [checkIpValue, setCheckIpValue] = useState("");
	const [checkResult, setCheckResult] = useState<IpCheckResult | null>(null);
	const [checkLoading, setCheckLoading] = useState(false);

	useEffect(() => {
		if (createDialogOpen || editBan) dialogMutation.clearError();
	}, [createDialogOpen, editBan, dialogMutation.clearError]);

	const fetchIpBans = useCallback(
		(page: number, limit: number) =>
			apiClient.getList<IpBan>("/api/admin/ip-bans", {
				page,
				limit,
				ip: filters.ip || undefined,
			}),
		[filters.ip],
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
	} = useAdminList(fetchIpBans);

	const handleFilterChange = useCallback((key: string, value: string) => {
		setFilters((prev) => ({ ...prev, [key]: value }));
	}, []);

	const handleClearFilters = useCallback(() => {
		setFilters({ ip: "" });
	}, []);

	const handleCreate = useCallback(
		async (payload: IpBanCreate) => {
			if (await dialogMutation.run(() => createIpBan(payload).then(() => {}), "创建 IP 封禁失败")) {
				setCreateDialogOpen(false);
				void refresh();
			}
		},
		[dialogMutation, refresh],
	);

	const handleUpdate = useCallback(
		async (id: number, payload: IpBanUpdate) => {
			if (
				await dialogMutation.run(() => updateIpBan(id, payload).then(() => {}), "保存 IP 封禁失败")
			) {
				setEditBan(null);
				void refresh();
			}
		},
		[dialogMutation, refresh],
	);

	const handleDelete = useCallback(
		(ban: IpBan) =>
			confirm.openConfirm({
				title: "删除 IP 封禁",
				description: `移除对 ${ban.ip} 的封禁？此操作不可撤销。`,
				errorFallback: "删除失败，请重试",
				onConfirm: async () => {
					await deleteIpBan(ban.id);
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
				title: "批量删除 IP 封禁",
				description: `将删除选中的 ${ids.length} 条IP 封禁规则，此操作不可撤销。`,
				errorFallback: "批量删除失败，请重试",
				onConfirm: async () => {
					await batchDeleteIpBans(ids);
					clearSelection();
					void refresh();
				},
			});
		},
		[selectedIds, confirm, clearSelection, refresh],
	);

	const handleCheckIp = useCallback(async () => {
		if (!checkIpValue.trim()) return;
		setCheckLoading(true);
		setCheckResult(null);
		try {
			const res = await apiClient.get<IpCheckResult>("/api/admin/ip-bans/check-ip", {
				ip: checkIpValue.trim(),
			});
			setCheckResult(res.data ?? null);
		} catch {
			setCheckResult(null);
		} finally {
			setCheckLoading(false);
		}
	}, [checkIpValue]);

	// ---------------------------------------------------------------------------
	// Column definitions
	// ---------------------------------------------------------------------------

	const columns: ColumnDef<IpBan>[] = [
		{
			key: "ip",
			header: "IP / 范围",
			cell: (row) => (
				<div>
					<span className="font-mono text-sm">{row.ip}</span>
					<IpLookupInline ip={row.ip} />
				</div>
			),
		},
		{
			key: "reason",
			header: "原因",
			cell: (row) => (
				<span className="block max-w-64 truncate" title={row.reason}>
					{row.reason || "—"}
				</span>
			),
		},
		{
			key: "createdBy",
			header: "创建者",
			cell: (row) =>
				row.adminId > 0 ? (
					<Link
						href={`/admin/users/${row.adminId}`}
						className="text-basalt-primary hover:underline"
					>
						{row.adminName}
					</Link>
				) : (
					row.adminName
				),
		},
		{
			key: "state",
			header: "状态",
			cell: (row) => (
				<Badge tone={ipBanStateVariant(!row.expiresAt || row.expiresAt * 1000 > Date.now())}>
					{row.expiresAt && row.expiresAt * 1000 <= Date.now() ? "已过期" : "生效中"}
				</Badge>
			),
		},
		{
			key: "expiresAt",
			header: "过期时间",
			cell: (row) => {
				if (!row.expiresAt) return <Badge tone={ipBanExpiryVariant(false)}>永久</Badge>;
				const expired = row.expiresAt * 1000 < Date.now();
				return (
					<span className={expired ? "text-basalt-muted-foreground line-through" : ""}>
						{formatExpiry(row.expiresAt)}
					</span>
				);
			},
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
							aria-label={`IP ${row.ip} 操作`}
						>
							<MoreHorizontal className="h-4 w-4" />
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuItem onClick={() => setEditBan(row)}>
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

	// ---------------------------------------------------------------------------
	// Render
	// ---------------------------------------------------------------------------

	return (
		<div className="space-y-4">
			<PageHeader
				title={
					<span className="flex items-center gap-2">
						<ShieldBan aria-hidden="true" className="h-5 w-5 text-basalt-primary" />
						IP 封禁
					</span>
				}
				description="管理 IP 地址封禁"
				actions={
					<Button size="sm" onClick={() => setCreateDialogOpen(true)}>
						<Plus className="mr-2 h-4 w-4" />
						添加封禁
					</Button>
				}
			/>
			<AdminMetrics
				items={[
					{
						label: "筛选结果",
						value: loading ? "—" : pagination.total,
						icon: ShieldBan,
						hint: "当前条件下的全部规则",
					},
					{
						label: "本页生效规则",
						value: loading
							? "—"
							: data.filter((r) => !r.expiresAt || r.expiresAt * 1000 > Date.now()).length,
						icon: ShieldCheck,
					},
					{
						label: "本页永久封禁",
						value: loading ? "—" : data.filter((r) => !r.expiresAt).length,
						icon: InfinityIcon,
					},
					{
						label: "本页已过期",
						value: loading
							? "—"
							: data.filter((r) => !!r.expiresAt && r.expiresAt * 1000 <= Date.now()).length,
						icon: Clock3,
					},
				]}
			/>

			{/* IP Check Tool */}
			<LayerCard padding="sm" className="space-y-2">
				<h2 className="flex items-center gap-2 text-sm font-medium text-basalt-foreground">
					<ScanLine aria-hidden="true" className="h-4 w-4 text-basalt-primary" />
					IP 地址检测
				</h2>
				<div className="flex items-center gap-2">
					<Input
						aria-label="要检测的 IP 地址"
						placeholder="输入要检测的 IP 地址..."
						value={checkIpValue}
						onChange={(e) => setCheckIpValue(e.target.value)}
						onKeyDown={(e) => e.key === "Enter" && handleCheckIp()}
						className="h-8 min-w-0 max-w-xs"
					/>
					<Button
						variant="outline"
						size="sm"
						className="h-8 shrink-0"
						onClick={handleCheckIp}
						disabled={checkLoading || !checkIpValue.trim()}
					>
						<Search className="mr-2 h-4 w-4" />
						{checkLoading ? "检测中..." : "检测"}
					</Button>
				</div>
				{checkResult && (
					<div className="mt-3">
						{checkResult.banned ? (
							<div className="space-y-1">
								<Badge tone={ipBanStateVariant(true)}>已封禁</Badge>
								{checkResult.matchingBans?.map((ban) => (
									<p key={ban.id} className="text-sm text-basalt-muted-foreground">
										匹配规则 <span className="font-mono">{ban.ip}</span>
										{ban.reason ? ` — ${ban.reason}` : ""}
										{ban.expiresAt ? ` (过期时间 ${formatExpiry(ban.expiresAt)})` : " (永久)"}
									</p>
								))}
							</div>
						) : (
							<Badge tone={ipBanStateVariant(false)}>未封禁</Badge>
						)}
					</div>
				)}
			</LayerCard>

			<AdminFilters
				filters={FILTERS}
				values={filters}
				onFilterChange={handleFilterChange}
				onClearAll={handleClearFilters}
			/>

			<LayerCard padding="none" className="overflow-hidden">
				<AdminDataTable
					label="IP 封禁列表"
					columns={columns}
					data={data}
					getRowId={(r) => r.id}
					selectable
					selectedIds={selectedIds}
					onSelectionChange={setSelectedIds}
					loading={loading}
					emptyMessage="暂无 IP 封禁记录"
				/>
				<AdminPagination pagination={pagination} onPageChange={handlePageChange} />
			</LayerCard>

			<AdminBatchBar
				selectedCount={selectedIds.size}
				actions={BATCH_ACTIONS}
				onAction={handleBatchAction}
				onClear={() => setSelectedIds(new Set())}
			/>

			<IpBanCreateDialog
				open={createDialogOpen}
				onOpenChange={setCreateDialogOpen}
				loading={dialogMutation.loading}
				error={dialogMutation.error}
				onCreate={handleCreate}
			/>

			<IpBanCreateDialog
				open={editBan !== null}
				onOpenChange={(open) => !open && setEditBan(null)}
				ipBan={editBan}
				loading={dialogMutation.loading}
				error={dialogMutation.error}
				onUpdate={handleUpdate}
			/>

			<AdminConfirmDialog {...confirm.dialogProps} />
		</div>
	);
}
