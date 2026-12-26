"use client";

import { Badge, Button, Input, LayerCard } from "@nocoo/basalt";
import { Loader } from "@nocoo/basalt/components/loader";
import { PageHeader } from "@nocoo/basalt/components/page-header";
import { SectionRule } from "@nocoo/basalt/components/section-rule";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@nocoo/basalt/components/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@nocoo/basalt/components/table";
import { Database, KeyRound, RefreshCw, ShieldCheck, Trash2 } from "@nocoo/basalt/icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminInlineMessage } from "@/components/admin/admin-inline-message";
import { AdminMetrics } from "@/components/admin/admin-metrics";
import { extractErrorMessage } from "@/lib/admin-error";
import {
	type CacheTier,
	cacheMutationError,
	type Footprint,
	formatBytes,
	formatCount,
	formatFootprint,
	formatTtl,
	mutationNotice,
	tierFromTtl,
} from "@/lib/admin-kv-cache";
import { apiClient } from "@/lib/api-client";

interface OverviewRow {
	family: string;
	displayName: string;
	category: string;
	status: string;
	pattern: string;
	ttl: number | "sticky" | "variable";
	tier?: CacheTier | null;
	nameSensitivity: "public" | "mask" | "hide";
	valueSensitivity: "public" | "mask-value" | "no-read";
	count: number;
	countKind?: "observed" | "at-least" | "unknown";
	truncated: boolean;
	presence: "present" | "absent" | "sensitive-hidden";
	sampleKeys: string[];
	footprint?: Footprint;
	actions?: {
		deleteEntry: boolean;
		invalidateGroup: boolean;
		restriction: string | null;
	};
}

interface ConfirmState {
	open: boolean;
	kind: "invalidate" | "delete" | null;
	family: string;
	label: string;
	action?: { kind: string };
	rawKey?: string;
}

const CLOSED_CONFIRM: ConfirmState = { open: false, kind: null, family: "", label: "" };

function groupInvalidateAction(row: OverviewRow): { kind: string } | null {
	switch (row.family) {
		case "forum:tree:v2":
			return { kind: "bump-forum-tree" };
		case "gen:thread:list:all":
			return { kind: "bump-thread-list-all" };
		case "gen:digest":
			return { kind: "bump-digest" };
		default:
			return null;
	}
}

export default function AdminKvMonitorPage() {
	const [rows, setRows] = useState<OverviewRow[]>([]);
	const [observedAt, setObservedAt] = useState<number | null>(null);
	const [loading, setLoading] = useState(true);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

	const [categoryFilter, setCategoryFilter] = useState("");
	const [searchQuery, setSearchQuery] = useState("");
	const [deleteFamily, setDeleteFamily] = useState("");
	const [deleteKey, setDeleteKey] = useState("");
	const [confirm, setConfirm] = useState<ConfirmState>(CLOSED_CONFIRM);

	const loadOverview = useCallback(async (capture = false) => {
		setLoading(true);
		setError(null);
		try {
			const { data } = capture
				? await apiClient.post<{ families: OverviewRow[]; observedAt: number | null }>(
						"/api/admin/kv/snapshot",
						{},
					)
				: await apiClient.get<{ families: OverviewRow[]; observedAt: number | null }>(
						"/api/admin/kv/overview",
					);
			setRows(data.families);
			setObservedAt(data.observedAt ?? null);
		} catch (err) {
			setError(extractErrorMessage(err, "加载 KV 状态失败"));
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		void loadOverview(false);
	}, [loadOverview]);

	const deletableFamilies = useMemo(() => rows.filter((row) => row.actions?.deleteEntry), [rows]);

	useEffect(() => {
		if (!deleteFamily && deletableFamilies.length > 0) {
			setDeleteFamily(deletableFamilies[0].family);
		}
	}, [deleteFamily, deletableFamilies]);

	const categories = useMemo(
		() => Array.from(new Set(rows.map((row) => row.category))).sort(),
		[rows],
	);

	const filteredRows = useMemo(() => {
		const q = searchQuery.trim().toLowerCase();
		return rows.filter((row) => {
			if (categoryFilter && row.category !== categoryFilter) return false;
			if (!q) return true;
			return (
				row.family.toLowerCase().includes(q) ||
				row.displayName.toLowerCase().includes(q) ||
				row.pattern.toLowerCase().includes(q)
			);
		});
	}, [rows, categoryFilter, searchQuery]);

	const summary = useMemo(() => {
		let totalKeys = 0;
		let totalBytes = 0;
		let hasBytes = false;
		let anyTruncated = false;
		let businessCount = 0;
		for (const row of rows) {
			totalKeys += row.count;
			if (row.truncated) anyTruncated = true;
			if (row.category === "cache") businessCount++;
			if (row.footprint && row.footprint.kind !== "unknown") {
				totalBytes += row.footprint.bytes;
				hasBytes = true;
			}
		}
		return {
			totalKeys,
			totalBytes: hasBytes ? totalBytes : null,
			anyTruncated,
			businessCount,
		};
	}, [rows]);

	const handleConfirm = async () => {
		if (!confirm.kind) return;
		setBusy(true);
		setNotice(null);
		try {
			if (confirm.kind === "invalidate" && confirm.action) {
				const { data } = await apiClient.post<{
					outcome?: string;
					error?: { message?: string; code?: string };
				}>("/api/admin/kv/refresh", { family: confirm.family, action: confirm.action });
				if (data.outcome !== "invalidated") {
					setNotice(
						mutationNotice({
							outcome: "failed",
							label: confirm.label,
							error: data.error?.message ?? data.error?.code,
						}),
					);
				} else {
					setNotice(
						mutationNotice({
							outcome: "invalidated",
							label: ` ${confirm.label}`,
							consistencyNote: "x",
						}),
					);
				}
			} else if (confirm.kind === "delete" && confirm.rawKey) {
				const { data } = await apiClient.post<{
					outcome: "deleted" | "failed" | "not-allowed";
					error?: { message?: string; code?: string };
				}>("/api/admin/kv/delete", { family: confirm.family, key: confirm.rawKey });
				if (data.outcome !== "deleted") {
					setNotice(
						mutationNotice({
							outcome: "failed",
							label: `删除 ${confirm.rawKey}`,
							error: cacheMutationError(data.error),
						}),
					);
				} else {
					setNotice(
						mutationNotice({
							outcome: "deleted",
							label: ` ${confirm.family}: ${confirm.rawKey}`,
							consistencyNote: "x",
						}),
					);
					setDeleteKey("");
				}
			}
			setConfirm(CLOSED_CONFIRM);
			await loadOverview(true);
		} catch (err) {
			setNotice(
				mutationNotice({
					outcome: "failed",
					label: confirm.label,
					error: extractErrorMessage(err, "操作失败"),
				}),
			);
			setConfirm(CLOSED_CONFIRM);
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="space-y-4">
			<PageHeader
				title={
					<span className="flex items-center gap-2">
						<Database aria-hidden="true" className="h-5 w-5 text-basalt-primary" />
						KV 缓存控制
					</span>
				}
				description="查看 KV 缓存快照、成组切换版本世代或按白名单删除单个业务键。"
				actions={
					<Button
						variant="outline"
						size="sm"
						onClick={() => void loadOverview(true)}
						disabled={loading || busy}
					>
						<RefreshCw className="mr-2 h-4 w-4" />
						生成快照
					</Button>
				}
			/>

			<p className="text-xs text-basalt-muted-foreground">
				{observedAt
					? `快照采集于 ${new Date(observedAt).toLocaleString("zh-CN")}（手动刷新）。`
					: "尚未生成快照，点击“生成快照”扫描当前 KV 键分布。"}
			</p>

			{error && <AdminInlineMessage variant="error" text={error} />}
			{notice && (
				<AdminInlineMessage
					variant={notice.type === "error" ? "error" : "success"}
					text={notice.text}
				/>
			)}

			<AdminMetrics
				items={[
					{
						label: "已登记家族",
						value: rows.length,
						icon: Database,
						hint: `其中业务缓存 ${summary.businessCount} 个`,
					},
					{
						label: "已观察条目 / 占用",
						value: `${formatCount(summary.totalKeys, summary.anyTruncated ? "at-least" : "observed")} · ${
							summary.totalBytes === null ? "未知" : formatBytes(summary.totalBytes)
						}`,
						icon: KeyRound,
						hint: "基于最近一次手动快照统计，不额外回源",
					},
					{
						label: "权限保护",
						value: "Key B + 白名单",
						icon: ShieldCheck,
						hint: "运行态与隐藏键名不可预览或删除",
					},
				]}
			/>

			<SectionRule title="按家族清理 / 浏览快照" />

			<LayerCard padding="sm" className="space-y-3">
				<div className="flex flex-wrap items-center gap-2">
					<Input
						aria-label="筛选家族"
						placeholder="按家族名称或键模板过滤..."
						value={searchQuery}
						onChange={(e) => setSearchQuery(e.target.value)}
						className="max-w-xs"
					/>
					<Button
						size="sm"
						variant={categoryFilter === "" ? "default" : "outline"}
						onClick={() => setCategoryFilter("")}
					>
						全部
					</Button>
					{categories.map((cat) => (
						<Button
							key={cat}
							size="sm"
							variant={categoryFilter === cat ? "default" : "outline"}
							onClick={() => setCategoryFilter(cat)}
						>
							{cat}
						</Button>
					))}
				</div>

				{loading ? (
					<div className="flex items-center justify-center py-10 text-xs text-basalt-muted-foreground">
						<Loader className="mr-2 h-4 w-4" showLabel={false} showElapsed={false} />
						加载 KV 快照…
					</div>
				) : filteredRows.length === 0 ? (
					<div className="py-10 text-center text-sm text-basalt-muted-foreground">
						暂无匹配的 KV 家族记录。
					</div>
				) : (
					<LayerCard.Well className="p-0 overflow-x-auto">
						<Table className="whitespace-nowrap [&_th]:px-3 [&_th]:py-2 [&_td]:px-3 [&_td]:py-2">
							<TableHeader>
								<TableRow>
									<TableHead>家族</TableHead>
									<TableHead>分类 / TTL</TableHead>
									<TableHead>数量 / 占用</TableHead>
									<TableHead>样本键</TableHead>
									<TableHead className="text-right">操作</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{filteredRows.map((row) => {
									const tier = row.tier ?? tierFromTtl(row.ttl);
									const action = groupInvalidateAction(row);
									return (
										<TableRow key={row.family}>
											<TableCell>
												<div className="font-medium text-sm">{row.displayName}</div>
												<div className="font-mono text-xs text-basalt-muted-foreground">
													{row.family}
												</div>
											</TableCell>
											<TableCell className="text-xs">
												<div className="flex items-center gap-1.5">
													<Badge variant="outline">{row.category}</Badge>
													{tier && <Badge variant="outline">{tier}</Badge>}
												</div>
												<div className="mt-1 text-basalt-muted-foreground">
													{formatTtl(row.ttl)}
												</div>
											</TableCell>
											<TableCell className="text-xs">
												<div>
													{formatCount(
														row.count,
														row.countKind ?? (row.truncated ? "at-least" : "observed"),
													)}
												</div>
												<div className="text-basalt-muted-foreground">
													{formatFootprint(row.footprint ?? { kind: "unknown" })}
												</div>
											</TableCell>
											<TableCell className="max-w-xs truncate font-mono text-xs text-basalt-muted-foreground">
												{row.nameSensitivity === "hide"
													? "[已隐藏]"
													: row.sampleKeys.length > 0
														? row.sampleKeys.join(", ")
														: "—"}
											</TableCell>
											<TableCell className="text-right">
												{action ? (
													<Button
														size="sm"
														variant="outline"
														disabled={busy}
														onClick={() =>
															setConfirm({
																open: true,
																kind: "invalidate",
																family: row.family,
																label: row.displayName,
																action,
															})
														}
													>
														<RefreshCw className="mr-1.5 h-3.5 w-3.5" />
														切换版本失效
													</Button>
												) : (
													<span className="text-xs text-basalt-muted-foreground">
														{row.actions?.restriction ?? "仅观察"}
													</span>
												)}
											</TableCell>
										</TableRow>
									);
								})}
							</TableBody>
						</Table>
					</LayerCard.Well>
				)}
			</LayerCard>

			<SectionRule title="按精确键删除单条业务缓存" />

			<LayerCard padding="sm" className="space-y-3">
				<div className="grid gap-3 md:grid-cols-[240px_1fr_auto]">
					<Select value={deleteFamily} onValueChange={setDeleteFamily}>
						<SelectTrigger aria-label="选择目标缓存家族" className="w-full">
							<SelectValue placeholder="选择目标缓存家族" />
						</SelectTrigger>
						<SelectContent>
							{deletableFamilies.map((row) => (
								<SelectItem key={row.family} value={row.family}>
									{row.family}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<Input
						aria-label="精确 KV 键名"
						placeholder="输入完整 KV 键名（例如 settings:all 或 forum:tree:v2:anon:g1）"
						value={deleteKey}
						onChange={(e) => setDeleteKey(e.target.value)}
					/>
					<Button
						variant="destructive"
						disabled={busy || !deleteFamily || deleteKey.trim().length === 0}
						onClick={() =>
							setConfirm({
								open: true,
								kind: "delete",
								family: deleteFamily,
								label: deleteKey.trim(),
								rawKey: deleteKey.trim(),
							})
						}
					>
						<Trash2 className="mr-1.5 h-4 w-4" />
						删除条目
					</Button>
				</div>
				<p className="text-xs text-basalt-muted-foreground">
					仅允许删除已登记且非运行态的业务缓存键；不会触及 D1 原始数据或会话凭证。
				</p>
			</LayerCard>

			<AdminConfirmDialog
				open={confirm.open}
				onOpenChange={(open) => {
					if (!open && !busy) setConfirm(CLOSED_CONFIRM);
				}}
				title={confirm.kind === "invalidate" ? "确认切换版本世代？" : "确认删除该 KV 键？"}
				description={
					confirm.kind === "invalidate"
						? `将通过递增世代让「${confirm.label}」相关缓存失效，不影响数据库源数据。`
						: `将删除 ${confirm.family} 中的键「${confirm.rawKey ?? ""}」。此操作仅作用于 KV 缓存副本。`
				}
				confirmLabel={confirm.kind === "invalidate" ? "确认失效" : "确认删除"}
				variant={confirm.kind === "delete" ? "destructive" : "default"}
				loading={busy}
				onConfirm={() => void handleConfirm()}
			/>
		</div>
	);
}
