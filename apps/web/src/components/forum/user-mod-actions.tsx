"use client";

import { Button } from "@nocoo/basalt/components/button";
import { Shield } from "@nocoo/basalt/icons";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { cn } from "@/lib/utils";
import { type ModAction, useUserModActions } from "@/viewmodels/forum/use-user-mod-actions";
import { UserModActionDialog, UserModActionDropdown } from "./user-mod-action-controls";

interface UserModActionsProps {
	userId: number;
	username: string;
	viewerRole: number;
	isSelf: boolean;
	variant?: "button" | "icon";
	size?: "sm" | "md";
	onActionComplete?: () => void;
	className?: string;
}

export function UserModActions({
	userId,
	username,
	viewerRole,
	isSelf,
	variant = "button",
	size = "sm",
	onActionComplete,
	className,
}: UserModActionsProps) {
	const router = useRouter();
	const canManageUsers = viewerRole >= 1 && viewerRole <= 2;

	const onAfterSuccess = useCallback(
		(action: Exclude<ModAction, null>) => {
			if (action === "nuke") {
				setTimeout(() => router.push("/"), 1000);
				return false;
			}
			onActionComplete?.();
			return true;
		},
		[onActionComplete, router],
	);

	const mod = useUserModActions({
		userId,
		enabled: canManageUsers && !isSelf,
		onAfterSuccess,
	});

	if (!canManageUsers || isSelf) return null;

	return (
		<>
			<UserModActionDropdown
				userIsMuted={mod.userStatus === -2}
				userIsBanned={mod.userStatus === -1}
				onAction={mod.selectAction}
				align="end"
				trigger={
					variant === "icon" ? (
						<Button
							variant="ghost"
							size="icon"
							disabled={mod.userStatus === null || mod.modActionLoading}
							aria-label="管理用户"
							className={cn("h-8 w-8", className)}
						>
							<Shield className="h-4 w-4" />
						</Button>
					) : (
						<Button
							variant="ghost"
							disabled={mod.userStatus === null || mod.modActionLoading}
							size={size}
							className={cn("gap-1 text-basalt-muted-foreground", className)}
						>
							<Shield className="h-3.5 w-3.5" />
							管理
						</Button>
					)
				}
			/>
			{mod.statusError && (
				<Button
					variant="ghost"
					size="sm"
					onClick={() => void mod.fetchUserStatus()}
					className="text-basalt-destructive"
				>
					{mod.statusError}，重试
				</Button>
			)}
			{mod.modAction && (
				<UserModActionDialog
					modAction={mod.modAction}
					username={username}
					message={mod.modActionMessage}
					loading={mod.modActionLoading}
					onClose={() => mod.setModAction(null)}
					onConfirm={mod.executeModAction}
				/>
			)}
		</>
	);
}
