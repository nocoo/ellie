"use client";

import { Button } from "@nocoo/basalt/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@nocoo/basalt/components/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@nocoo/basalt/components/dropdown-menu";
import { Ban, Loader2, Trash2, VolumeX } from "@nocoo/basalt/icons";
import { DropdownMenuSeparator } from "@nocoo/basalt/primitives/dropdown-menu";
import type { ReactElement } from "react";
import { cn } from "@/lib/utils";
import {
	MOD_ACTION_CONFIG,
	type ModAction,
	type ModActionMessage,
} from "@/viewmodels/forum/use-user-mod-actions";

interface UserModActionDialogProps {
	modAction: Exclude<ModAction, null>;
	username: string;
	message: ModActionMessage | null;
	loading: boolean;
	onClose: () => void;
	onConfirm: () => void;
}

export function UserModActionDialog({
	modAction,
	username,
	message,
	loading,
	onClose,
	onConfirm,
}: UserModActionDialogProps) {
	const config = MOD_ACTION_CONFIG[modAction];
	const ActionIcon =
		modAction === "nuke" ? Trash2 : modAction === "mute" || modAction === "unmute" ? VolumeX : Ban;
	return (
		<Dialog open onOpenChange={(open) => !open && !loading && onClose()}>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2">
						<ActionIcon className="h-5 w-5 text-basalt-primary" />
						{config.title}
					</DialogTitle>
					<DialogDescription className="break-words leading-6">
						{config.description(username)}
					</DialogDescription>
				</DialogHeader>
				{message && (
					<div
						className={cn(
							"text-sm px-3 py-2 rounded-md",
							message.type === "success"
								? "bg-basalt-success/15 text-basalt-success dark:bg-basalt-success/20"
								: "bg-basalt-destructive/15 text-basalt-destructive dark:bg-basalt-destructive/20",
						)}
					>
						{message.text}
					</div>
				)}
				<DialogFooter>
					<Button variant="outline" disabled={loading} onClick={onClose}>
						取消
					</Button>
					<Button variant={config.variant} onClick={onConfirm} disabled={loading}>
						{loading && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
						{config.confirmText}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

interface UserModActionDropdownProps {
	userIsMuted: boolean;
	userIsBanned: boolean;
	onAction: (action: Exclude<ModAction, null>) => void;
	trigger: ReactElement;
	align?: "start" | "center" | "end";
	side?: "top" | "right" | "bottom" | "left";
}

export function UserModActionDropdown({
	userIsMuted,
	userIsBanned,
	onAction,
	trigger,
	align = "end",
	side,
}: UserModActionDropdownProps) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
			<DropdownMenuContent align={align} side={side} className="min-w-[160px]">
				{userIsMuted ? (
					<DropdownMenuItem onClick={() => onAction("unmute")}>
						<VolumeX className="h-4 w-4" />
						解除禁言
					</DropdownMenuItem>
				) : (
					<DropdownMenuItem onClick={() => onAction("mute")} disabled={userIsBanned}>
						<VolumeX className="h-4 w-4" />
						禁止发言
					</DropdownMenuItem>
				)}
				<DropdownMenuSeparator />
				{userIsBanned ? (
					<DropdownMenuItem onClick={() => onAction("unban")}>
						<Ban className="h-4 w-4" />
						解除封禁
					</DropdownMenuItem>
				) : (
					<DropdownMenuItem className="text-basalt-destructive" onClick={() => onAction("ban")}>
						<Ban className="h-4 w-4" />
						封禁用户
					</DropdownMenuItem>
				)}
				{!userIsBanned && (
					<DropdownMenuItem className="text-basalt-destructive" onClick={() => onAction("nuke")}>
						<Trash2 className="h-4 w-4" />
						封禁并删除内容
					</DropdownMenuItem>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
