"use client";

import {
	Button,
	Dialog,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	Input,
	Label,
	SegmentControl,
} from "@nocoo/basalt";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@nocoo/basalt/components/select";
import { Textarea } from "@nocoo/basalt/components/textarea";
import { FolderPen, FolderPlus, Save } from "@nocoo/basalt/icons";
import { useCallback, useEffect, useState } from "react";
import { AdminDialogContent } from "@/components/admin/admin-dialog-content";
import type { Forum, ForumCreate, ForumType, ForumUpdate } from "@/viewmodels/admin/forums";
import { AdminInlineMessage } from "./admin-inline-message";
import { ForumThreadTypesPanel } from "./forum-thread-types-panel";

type ForumFormDialogBaseProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	forums: Forum[];
	loading?: boolean;
	error?: string | null;
};

export type ForumFormDialogProps = ForumFormDialogBaseProps &
	(
		| {
				mode: "create";
				forum?: null;
				onSave: (data: ForumCreate) => void;
		  }
		| {
				mode: "edit";
				forum: Forum | null;
				onSave: (id: number, data: ForumUpdate) => void;
		  }
	);

const STATUS_OPTIONS = [
	{ value: 1, label: "正常" },
	{ value: 0, label: "隐藏" },
];

const TYPE_OPTIONS: { value: ForumType; label: string }[] = [
	{ value: "group", label: "分区" },
	{ value: "forum", label: "版块" },
	{ value: "sub", label: "子版块" },
];

export function ForumFormDialog(props: ForumFormDialogProps) {
	const { mode, open, onOpenChange, forums, loading = false, error } = props;
	const forum = mode === "edit" ? props.forum : null;
	const idPrefix = mode === "create" ? "create" : "edit";

	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [icon, setIcon] = useState("");
	const [displayOrder, setDisplayOrder] = useState(0);
	const [status, setStatus] = useState(1);
	const [type, setType] = useState<ForumType>("forum");
	const [parentId, setParentId] = useState(0);
	const [threadTypesResetKey, setThreadTypesResetKey] = useState(0);

	useEffect(() => {
		if (!open) return;
		if (mode === "edit") {
			if (!forum) return;
			setName(forum.name);
			setDescription(forum.description);
			setIcon(forum.icon);
			setDisplayOrder(forum.displayOrder);
			setStatus(forum.status);
			setType(forum.type);
			setParentId(forum.parentId);
			setThreadTypesResetKey((k) => k + 1);
		} else {
			setName("");
			setDescription("");
			setIcon("");
			setDisplayOrder(0);
			setStatus(1);
			setType("forum");
			setParentId(0);
		}
	}, [open, mode, forum]);

	const getValidParents = useCallback(() => {
		if (type === "group") return [];
		if (mode === "edit" && !forum) return [];
		const targetType: ForumType = type === "forum" ? "group" : "forum";
		return forums.filter((f) => f.type === targetType && (mode !== "edit" || f.id !== forum?.id));
	}, [forums, type, mode, forum]);

	useEffect(() => {
		if (type === "group") {
			setParentId(0);
			return;
		}
		const validParents = getValidParents();
		if (mode === "create") {
			setParentId(validParents.length > 0 ? validParents[0].id : 0);
		} else if (validParents.length > 0 && !validParents.some((p) => p.id === parentId)) {
			setParentId(validParents[0].id);
		}
	}, [type, getValidParents, mode, parentId]);

	const handleSave = useCallback(() => {
		if (!name.trim() || loading) return;
		const payload: ForumCreate = {
			name: name.trim(),
			description: description.trim(),
			icon: icon.trim(),
			displayOrder,
			status,
			type,
			parentId,
		};
		if (props.mode === "create") {
			props.onSave(payload);
		} else if (props.forum) {
			props.onSave(props.forum.id, payload);
		}
	}, [name, description, icon, displayOrder, status, type, parentId, loading, props]);

	const validParents = getValidParents();
	const Icon = mode === "create" ? FolderPlus : FolderPen;

	return (
		<Dialog open={open} onOpenChange={(next) => !loading && onOpenChange(next)}>
			<AdminDialogContent
				size="xl"
				aria-describedby={undefined}
				closeDisabled={loading}
				className="max-h-[85dvh] overflow-hidden"
			>
				<DialogHeader className="shrink-0 border-b border-basalt-border/50 pb-4">
					<DialogTitle className="flex items-center gap-2 text-base">
						<Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-basalt-primary" />
						{mode === "create" ? "创建版块" : "编辑版块"}
					</DialogTitle>
				</DialogHeader>

				{error && <AdminInlineMessage variant="error" text={error} dense />}

				<div className="min-h-0 flex-1 overflow-y-auto -m-1 p-1">
					<fieldset disabled={loading} className="grid grid-cols-1 min-w-0 gap-4 sm:grid-cols-2">
						<SegmentControl
							disabled={loading}
							legend="类型"
							appearance="surface"
							fullWidth
							className="sm:col-span-2"
							value={type}
							onValueChange={(value) => setType(value as ForumType)}
							options={TYPE_OPTIONS}
						/>

						{type !== "group" && validParents.length > 0 && (
							<div className="grid grid-cols-1 gap-2 min-w-0">
								<Label htmlFor={`${idPrefix}-parent`}>
									上级{type === "forum" ? "分区" : "版块"}
								</Label>
								<Select
									disabled={loading}
									value={String(parentId)}
									onValueChange={(value) => setParentId(Number(value))}
								>
									<SelectTrigger id={`${idPrefix}-parent`}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{[
											...(type === "forum" ? [{ value: 0, label: "无上级分区" }] : []),
											...validParents.map((p) => ({ value: p.id, label: p.name })),
										].map((option) => (
											<SelectItem key={option.value} value={String(option.value)}>
												{option.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						)}

						<div className="grid grid-cols-1 gap-2 min-w-0 sm:col-span-2">
							<Label htmlFor={`${idPrefix}-name`}>名称</Label>
							<Input
								id={`${idPrefix}-name`}
								value={name}
								onChange={(e) => setName(e.target.value)}
								maxLength={100}
								placeholder="版块名称"
							/>
						</div>

						<div className="grid grid-cols-1 gap-2 min-w-0 sm:col-span-2">
							<Label htmlFor={`${idPrefix}-description`}>描述</Label>
							<Textarea
								id={`${idPrefix}-description`}
								value={description}
								onChange={(e) => setDescription(e.target.value)}
								className="min-h-20 resize-none"
								placeholder="版块描述"
								maxLength={500}
							/>
						</div>

						<div className="grid grid-cols-1 gap-2 min-w-0">
							<Label htmlFor={`${idPrefix}-icon`}>图标</Label>
							<Input
								id={`${idPrefix}-icon`}
								value={icon}
								onChange={(e) => setIcon(e.target.value)}
								maxLength={100}
								placeholder="图标 URL 或 emoji"
							/>
						</div>

						<div className="grid grid-cols-2 gap-4">
							<div className="grid grid-cols-1 gap-2 min-w-0">
								<Label htmlFor={`${idPrefix}-order`}>排序</Label>
								<Input
									id={`${idPrefix}-order`}
									type="number"
									value={displayOrder}
									onChange={(e) => setDisplayOrder(Number(e.target.value))}
									min={0}
								/>
							</div>

							<div className="grid grid-cols-1 gap-2 min-w-0">
								<Label htmlFor={`${idPrefix}-status`}>状态</Label>
								<Select
									disabled={loading}
									value={String(status)}
									onValueChange={(value) => setStatus(Number(value))}
								>
									<SelectTrigger id={`${idPrefix}-status`}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{STATUS_OPTIONS.map((option) => (
											<SelectItem key={option.value} value={String(option.value)}>
												{option.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						</div>

						{mode === "edit" && type !== "group" && (
							<div className="min-w-0 sm:col-span-2">
								<ForumThreadTypesPanel forumId={forum?.id ?? null} resetKey={threadTypesResetKey} />
							</div>
						)}
					</fieldset>
				</div>

				<DialogFooter className="shrink-0 border-t border-basalt-border/50 pt-4">
					<Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
						取消
					</Button>
					<Button onClick={handleSave} disabled={!name.trim() || loading}>
						<Save aria-hidden="true" className="mr-2 h-4 w-4" />
						{mode === "create"
							? loading
								? "创建中..."
								: "创建版块"
							: loading
								? "保存中..."
								: "保存"}
					</Button>
				</DialogFooter>
			</AdminDialogContent>
		</Dialog>
	);
}
