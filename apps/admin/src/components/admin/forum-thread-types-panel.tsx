"use client";

import {
	Badge,
	Button,
	Checkbox,
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
	Input,
	Label,
	LayerCard,
} from "@nocoo/basalt";
import { Loader } from "@nocoo/basalt/components/loader";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@nocoo/basalt/components/table";
import {
	ArrowDown,
	ArrowUp,
	ChevronDown,
	ChevronRight,
	Pencil,
	Plus,
	Trash2,
	X,
} from "@nocoo/basalt/icons";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { extractErrorMessage } from "@/lib/admin-error";
import {
	configFlagLabel,
	createForumThreadType,
	deleteForumThreadType,
	diffConfig,
	type ForumThreadType,
	type ForumThreadTypeCreate,
	type ForumThreadTypeListResponse,
	type ForumThreadTypesConfig,
	type ForumThreadTypeUpdate,
	fetchForumThreadTypes,
	reorderForumThreadTypes,
	updateForumThreadType,
	updateForumThreadTypesConfig,
	validateConfig,
} from "@/viewmodels/admin/forum-thread-types";
import { AdminConfirmDialog } from "./admin-confirm-dialog";
import { AdminInlineMessage } from "./admin-inline-message";

export interface ForumThreadTypesPanelProps {
	forumId: number | null;
	resetKey?: number;
}

type LoadState =
	| { kind: "idle" }
	| { kind: "loading" }
	| { kind: "ready"; data: ForumThreadTypeListResponse }
	| { kind: "error"; message: string };

type PanelMessage = { variant: "success" | "error"; text: string };

const CONFIG_FLAGS: (keyof ForumThreadTypesConfig)[] = [
	"enabled",
	"required",
	"listable",
	"prefix",
];

function sortThreadTypes(list: ForumThreadType[]): ForumThreadType[] {
	return list.slice().sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id);
}

export function ForumThreadTypesPanel({ forumId, resetKey = 0 }: ForumThreadTypesPanelProps) {
	const flagIdPrefix = useId();
	const [expanded, setExpanded] = useState(false);
	const [state, setState] = useState<LoadState>({ kind: "idle" });
	const [configDraft, setConfigDraft] = useState<ForumThreadTypesConfig | null>(null);
	const [configSaving, setConfigSaving] = useState(false);
	const [configError, setConfigError] = useState<string | null>(null);
	const [rowMessage, setRowMessage] = useState<PanelMessage | null>(null);
	const [busyRowId, setBusyRowId] = useState<number | null>(null);
	const [editingId, setEditingId] = useState<number | null>(null);
	const [creating, setCreating] = useState(false);
	const [deleteTarget, setDeleteTarget] = useState<ForumThreadType | null>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: resetKey IS the trigger; body only invokes stable setters
	useEffect(() => {
		setExpanded(false);
		setState({ kind: "idle" });
		setConfigDraft(null);
		setConfigError(null);
		setRowMessage(null);
		setBusyRowId(null);
		setEditingId(null);
		setCreating(false);
		setDeleteTarget(null);
	}, [resetKey]);

	const load = useCallback(async () => {
		if (!forumId) return;
		setState({ kind: "loading" });
		try {
			const data = await fetchForumThreadTypes(forumId);
			setState({ kind: "ready", data });
			setConfigDraft(data.config);
		} catch (err) {
			setState({ kind: "error", message: extractErrorMessage(err, "加载主题分类失败") });
		}
	}, [forumId]);

	useEffect(() => {
		if (expanded && state.kind === "idle") void load();
	}, [expanded, state.kind, load]);

	const replaceTypes = useCallback((mutator: (prev: ForumThreadType[]) => ForumThreadType[]) => {
		setState((prev) =>
			prev.kind === "ready"
				? { kind: "ready", data: { ...prev.data, types: mutator(prev.data.types) } }
				: prev,
		);
	}, []);

	const handleConfigSave = useCallback(async () => {
		if (!forumId || state.kind !== "ready" || !configDraft) return;
		const invariantError = validateConfig(configDraft);
		if (invariantError) return setConfigError(invariantError);
		const patch = diffConfig(state.data.config, configDraft);
		if (Object.keys(patch).length === 0) return setConfigError("没有需要保存的更改");

		setConfigSaving(true);
		setConfigError(null);
		try {
			const result = await updateForumThreadTypesConfig(forumId, patch);
			setState({ kind: "ready", data: { ...state.data, config: result.config } });
			setConfigDraft(result.config);
		} catch (err) {
			setConfigError(extractErrorMessage(err, "保存主题分类配置失败"));
		} finally {
			setConfigSaving(false);
		}
	}, [forumId, state, configDraft]);

	const handleCreate = useCallback(
		async (body: ForumThreadTypeCreate) => {
			if (!forumId) return;
			setRowMessage(null);
			try {
				const row = await createForumThreadType(forumId, body);
				replaceTypes((prev) => sortThreadTypes([...prev, row]));
				setCreating(false);
				setRowMessage({ variant: "success", text: `已创建分类「${row.name}」` });
			} catch (err) {
				setRowMessage({ variant: "error", text: extractErrorMessage(err, "创建分类失败") });
			}
		},
		[forumId, replaceTypes],
	);

	const handleUpdate = useCallback(
		async (id: number, body: ForumThreadTypeUpdate) => {
			setRowMessage(null);
			setBusyRowId(id);
			try {
				const updated = await updateForumThreadType(id, body);
				replaceTypes((prev) => sortThreadTypes(prev.map((t) => (t.id === id ? updated : t))));
				setEditingId(null);
				setRowMessage({ variant: "success", text: `已更新「${updated.name}」` });
			} catch (err) {
				setRowMessage({ variant: "error", text: extractErrorMessage(err, "更新分类失败") });
			} finally {
				setBusyRowId(null);
			}
		},
		[replaceTypes],
	);

	const handleDelete = useCallback(
		async (row: ForumThreadType) => {
			setRowMessage(null);
			setBusyRowId(row.id);
			try {
				const result = await deleteForumThreadType(row.id);
				if (result.deleted) {
					replaceTypes((prev) => prev.filter((t) => t.id !== row.id));
					setRowMessage({ variant: "success", text: `已删除「${row.name}」` });
				} else {
					replaceTypes((prev) => prev.map((t) => (t.id === row.id ? { ...t, enabled: false } : t)));
					setRowMessage({
						variant: "success",
						text: `已停用「${row.name}」（仍被 ${result.threadCount ?? 0} 个主题引用，未删除）`,
					});
				}
				setDeleteTarget(null);
			} catch (err) {
				setRowMessage({ variant: "error", text: extractErrorMessage(err, "删除分类失败") });
			} finally {
				setBusyRowId(null);
			}
		},
		[replaceTypes],
	);

	const handleMove = useCallback(
		async (index: number, dir: -1 | 1) => {
			if (!forumId || state.kind !== "ready") return;
			const list = state.data.types;
			const target = index + dir;
			if (target < 0 || target >= list.length) return;
			const reordered = list.slice();
			const [moved] = reordered.splice(index, 1);
			reordered.splice(target, 0, moved);

			replaceTypes(() => reordered.map((t, i) => ({ ...t, displayOrder: i })));
			setRowMessage(null);
			setBusyRowId(moved.id);
			try {
				await reorderForumThreadTypes(
					forumId,
					reordered.map((t) => t.id),
				);
				setRowMessage({ variant: "success", text: "已调整顺序" });
			} catch (err) {
				setRowMessage({ variant: "error", text: extractErrorMessage(err, "调整顺序失败") });
				void load();
			} finally {
				setBusyRowId(null);
			}
		},
		[forumId, state, replaceTypes, load],
	);

	if (forumId === null) {
		return (
			<LayerCard padding="sm" className="text-xs text-basalt-muted-foreground">
				主题分类需要在版块创建后才能配置。
			</LayerCard>
		);
	}

	const readyData = state.kind === "ready" ? state.data : null;

	return (
		<Collapsible open={expanded} onOpenChange={setExpanded}>
			<LayerCard padding="none" outlined>
				<CollapsibleTrigger asChild>
					<Button
						type="button"
						className="h-auto w-full shrink justify-between gap-3 px-3 py-2 text-left whitespace-normal"
						variant="ghost"
						size="sm"
					>
						<span className="flex items-center gap-2">
							{expanded ? (
								<ChevronDown className="h-4 w-4 text-basalt-muted-foreground" />
							) : (
								<ChevronRight className="h-4 w-4 text-basalt-muted-foreground" />
							)}
							<span>主题分类</span>
							{readyData && (
								<Badge tone={readyData.config.enabled ? "info" : "neutral"}>
									{readyData.config.enabled ? "已启用" : "未启用"}
								</Badge>
							)}
						</span>
						{state.kind === "loading" && (
							<Loader className="h-3.5 w-3.5" showLabel={false} showElapsed={false} />
						)}
					</Button>
				</CollapsibleTrigger>

				<CollapsibleContent unstyled>
					<LayerCard.Well>
						{state.kind === "error" && (
							<AdminInlineMessage variant="error" text={state.message} dense />
						)}
						{state.kind === "loading" && (
							<div className="flex items-center gap-2 text-xs text-basalt-muted-foreground">
								<Loader className="h-3.5 w-3.5" showLabel={false} showElapsed={false} />
								加载中...
							</div>
						)}

						{readyData && configDraft && (
							<div className="space-y-4">
								<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
									{CONFIG_FLAGS.map((key) => {
										const inputId = `${flagIdPrefix}-${key}`;
										return (
											<LayerCard
												padding="sm"
												key={key}
												className="flex items-center justify-between text-sm"
											>
												<Label htmlFor={inputId}>{configFlagLabel(key)}</Label>
												<Checkbox
													id={inputId}
													checked={configDraft[key]}
													onCheckedChange={(checked) => {
														setConfigDraft((prev) =>
															prev ? { ...prev, [key]: checked === true } : prev,
														);
														setConfigError(null);
													}}
													disabled={configSaving}
													className="h-4 w-4 cursor-pointer"
												/>
											</LayerCard>
										);
									})}
								</div>

								{configError && <AdminInlineMessage variant="error" text={configError} dense />}

								<div className="flex items-center justify-end">
									<Button size="sm" onClick={handleConfigSave} disabled={configSaving}>
										{configSaving ? "保存中..." : "保存配置"}
									</Button>
								</div>

								{rowMessage && (
									<AdminInlineMessage variant={rowMessage.variant} text={rowMessage.text} dense />
								)}

								<div className="space-y-2">
									<div className="flex items-center justify-between">
										<h4 className="text-sm font-medium">分类列表</h4>
										<Button
											size="sm"
											variant="outline"
											onClick={() => {
												setCreating(true);
												setRowMessage(null);
											}}
											disabled={creating}
										>
											<Plus className="mr-1 h-3.5 w-3.5" /> 新建分类
										</Button>
									</div>

									{creating && (
										<LayerCard padding="sm">
											<ThreadTypeInlineForm
												mode="create"
												onSubmit={handleCreate}
												onCancel={() => setCreating(false)}
											/>
										</LayerCard>
									)}

									{readyData.types.length === 0 && !creating ? (
										<LayerCard padding="sm" className="text-xs text-basalt-muted-foreground">
											暂无主题分类。点击"新建分类"添加第一项。
										</LayerCard>
									) : (
										<Table aria-label="主题分类列表">
											<TableHeader>
												<TableRow>
													<TableHead className="w-8 text-right">#</TableHead>
													<TableHead>名称</TableHead>
													<TableHead className="text-right">状态</TableHead>
													<TableHead className="hidden text-right sm:table-cell">
														来源 typeid
													</TableHead>
													<TableHead className="text-right">操作</TableHead>
												</TableRow>
											</TableHeader>
											<TableBody>
												{readyData.types.map((t, idx) => (
													<ThreadTypeRow
														key={t.id}
														row={t}
														index={idx}
														total={readyData.types.length}
														editing={editingId === t.id}
														busy={busyRowId === t.id}
														onStartEdit={() => setEditingId(t.id)}
														onCancelEdit={() => setEditingId(null)}
														onUpdate={handleUpdate}
														onDelete={() => {
															setRowMessage(null);
															setDeleteTarget(t);
														}}
														onToggleEnabled={() => void handleUpdate(t.id, { enabled: !t.enabled })}
														onMoveUp={() => void handleMove(idx, -1)}
														onMoveDown={() => void handleMove(idx, 1)}
													/>
												))}
											</TableBody>
										</Table>
									)}
								</div>
							</div>
						)}
					</LayerCard.Well>
				</CollapsibleContent>
			</LayerCard>

			<AdminConfirmDialog
				open={deleteTarget !== null}
				onOpenChange={(next) => {
					if (!next) setDeleteTarget(null);
				}}
				title="删除主题分类"
				description={`删除「${deleteTarget?.name ?? ""}」？如果仍有主题引用，会自动停用该分类并保留历史关联。`}
				variant="destructive"
				loading={busyRowId !== null}
				error={rowMessage?.variant === "error" ? rowMessage.text : null}
				onConfirm={() => {
					if (deleteTarget) void handleDelete(deleteTarget);
				}}
			/>
		</Collapsible>
	);
}

interface ThreadTypeRowProps {
	row: ForumThreadType;
	index: number;
	total: number;
	editing: boolean;
	busy: boolean;
	onStartEdit: () => void;
	onCancelEdit: () => void;
	onUpdate: (id: number, body: ForumThreadTypeUpdate) => void;
	onDelete: () => void;
	onToggleEnabled: () => void;
	onMoveUp: () => void;
	onMoveDown: () => void;
}

function ThreadTypeRow({
	row,
	index,
	total,
	editing,
	busy,
	onStartEdit,
	onCancelEdit,
	onUpdate,
	onDelete,
	onToggleEnabled,
	onMoveUp,
	onMoveDown,
}: ThreadTypeRowProps) {
	if (editing) {
		return (
			<TableRow>
				<TableCell colSpan={5}>
					<ThreadTypeInlineForm
						mode="edit"
						row={row}
						busy={busy}
						onSubmit={(patch) => onUpdate(row.id, patch)}
						onCancel={onCancelEdit}
					/>
				</TableCell>
			</TableRow>
		);
	}

	return (
		<TableRow>
			<TableCell className="text-right tabular-nums text-xs text-basalt-muted-foreground">
				{row.displayOrder}
			</TableCell>
			<TableCell>
				<div className="flex items-center gap-2">
					<span className="max-w-48 truncate font-medium text-basalt-foreground" title={row.name}>
						{row.name}
					</span>
					{row.moderatorOnly && (
						<Badge variant="outline" className="text-xs">
							仅版主
						</Badge>
					)}
				</div>
			</TableCell>
			<TableCell className="text-right">
				<Badge tone={row.enabled ? "info" : "neutral"}>{row.enabled ? "启用" : "已停用"}</Badge>
			</TableCell>
			<TableCell
				className="hidden text-right text-xs text-basalt-muted-foreground tabular-nums sm:table-cell"
				title="Discuz 本地 typeid（迁移调试用，只读）"
			>
				#{row.sourceTypeid}
			</TableCell>
			<TableCell>
				<div className="flex items-center justify-end gap-1">
					<Button
						size="icon"
						variant="ghost"
						className="h-7 w-7"
						onClick={onMoveUp}
						disabled={busy || index === 0}
						aria-label="上移"
					>
						<ArrowUp className="h-3.5 w-3.5" />
					</Button>
					<Button
						size="icon"
						variant="ghost"
						className="h-7 w-7"
						onClick={onMoveDown}
						disabled={busy || index === total - 1}
						aria-label="下移"
					>
						<ArrowDown className="h-3.5 w-3.5" />
					</Button>
					<Button
						size="icon"
						variant="ghost"
						className="h-7 w-7"
						onClick={onStartEdit}
						disabled={busy}
						aria-label="编辑"
					>
						<Pencil className="h-3.5 w-3.5" />
					</Button>
					<Button
						size="icon"
						variant="ghost"
						className="h-7 w-7"
						onClick={onToggleEnabled}
						disabled={busy}
						aria-label={row.enabled ? "停用" : "启用"}
					>
						{row.enabled ? (
							<X className="h-3.5 w-3.5" />
						) : (
							<Plus className="h-3.5 w-3.5 rotate-45" />
						)}
					</Button>
					<Button
						size="icon"
						variant="ghost"
						className="h-7 w-7 text-basalt-danger"
						onClick={onDelete}
						disabled={busy}
						aria-label="删除"
					>
						<Trash2 className="h-3.5 w-3.5" />
					</Button>
				</div>
			</TableCell>
		</TableRow>
	);
}

type ThreadTypeInlineFormProps =
	| {
			mode: "create";
			row?: undefined;
			busy?: false;
			onSubmit: (body: ForumThreadTypeCreate) => void;
			onCancel: () => void;
	  }
	| {
			mode: "edit";
			row: ForumThreadType;
			busy: boolean;
			onSubmit: (patch: ForumThreadTypeUpdate) => void;
			onCancel: () => void;
	  };

function ThreadTypeInlineForm(props: ThreadTypeInlineFormProps) {
	const uid = useId();
	const initial = props.row ?? { name: "", displayOrder: 0, icon: "", moderatorOnly: false };
	const [name, setName] = useState(initial.name);
	const [displayOrder, setDisplayOrder] = useState(initial.displayOrder);
	const [icon, setIcon] = useState(initial.icon);
	const [moderatorOnly, setModeratorOnly] = useState(initial.moderatorOnly);

	const patch = useMemo<ForumThreadTypeUpdate>(() => {
		if (!props.row) return {};
		const out: ForumThreadTypeUpdate = {};
		if (name.trim() !== props.row.name) out.name = name.trim();
		if (displayOrder !== props.row.displayOrder) out.displayOrder = displayOrder;
		if (icon.trim() !== props.row.icon) out.icon = icon.trim();
		if (moderatorOnly !== props.row.moderatorOnly) out.moderatorOnly = moderatorOnly;
		return out;
	}, [name, displayOrder, icon, moderatorOnly, props.row]);

	const busy = props.busy ?? false;
	const canSubmit =
		props.mode === "create"
			? name.trim().length > 0
			: Object.keys(patch).length > 0 && name.trim().length > 0 && !busy;

	return (
		<div>
			<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
				<div className="grid grid-cols-1 gap-1 min-w-0 text-xs">
					<Label htmlFor={`${uid}-name`} className="text-basalt-muted-foreground">
						名称
					</Label>
					<Input
						id={`${uid}-name`}
						value={name}
						onChange={(e) => setName(e.target.value)}
						maxLength={100}
						placeholder="分类名"
					/>
				</div>
				<div className="grid grid-cols-1 gap-1 min-w-0 text-xs">
					<Label htmlFor={`${uid}-order`} className="text-basalt-muted-foreground">
						排序
					</Label>
					<Input
						id={`${uid}-order`}
						type="number"
						value={displayOrder}
						onChange={(e) => setDisplayOrder(Number(e.target.value) || 0)}
						min={0}
					/>
				</div>
				<div className="grid grid-cols-1 gap-1 min-w-0 text-xs sm:col-span-2">
					<Label htmlFor={`${uid}-icon`} className="text-basalt-muted-foreground">
						图标 (URL 或 emoji，可空)
					</Label>
					<Input
						id={`${uid}-icon`}
						value={icon}
						onChange={(e) => setIcon(e.target.value)}
						maxLength={200}
						placeholder=""
					/>
				</div>
				<div className="flex items-center gap-2 text-xs sm:col-span-2">
					<Checkbox
						id={`${uid}-mod`}
						checked={moderatorOnly}
						onCheckedChange={(checked) => setModeratorOnly(checked === true)}
						className="h-4 w-4 cursor-pointer"
					/>
					<Label htmlFor={`${uid}-mod`}>仅版主可选 (moderatorOnly)</Label>
				</div>
			</div>
			<div className="mt-3 flex items-center justify-end gap-2">
				<Button size="sm" variant="ghost" onClick={props.onCancel} disabled={busy}>
					取消
				</Button>
				<Button
					size="sm"
					disabled={!canSubmit}
					onClick={() => {
						if (props.mode === "create") {
							props.onSubmit({
								name: name.trim(),
								displayOrder,
								icon: icon.trim(),
								moderatorOnly,
							});
						} else {
							props.onSubmit(patch);
						}
					}}
				>
					{props.mode === "create" ? "创建" : busy ? "保存中..." : "保存"}
				</Button>
			</div>
		</div>
	);
}
