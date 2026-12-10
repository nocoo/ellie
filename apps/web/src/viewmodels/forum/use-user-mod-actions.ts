"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useForumToast } from "@/components/forum/forum-toast";
import { apiClient } from "@/lib/api-client";

export type ModAction = "mute" | "ban" | "nuke" | "unmute" | "unban" | null;

export interface ModActionMessage {
	type: "success" | "error";
	text: string;
}

export const MOD_ACTION_CONFIG: Record<
	Exclude<ModAction, null>,
	{
		title: string;
		description: (username: string) => string;
		confirmText: string;
		variant: "default" | "destructive";
		endpoint: (userId: number) => string;
	}
> = {
	mute: {
		title: "禁止发言",
		description: (u) => `确定禁止 ${u} 发言？禁言后该用户将无法发帖和回复。`,
		confirmText: "禁言",
		variant: "default",
		endpoint: (id) => `/api/v1/moderation/users/${id}/mute`,
	},
	unmute: {
		title: "解除禁言",
		description: (u) => `确定解除 ${u} 的禁言？该用户将恢复发帖权限。`,
		confirmText: "解除禁言",
		variant: "default",
		endpoint: (id) => `/api/v1/moderation/users/${id}/unmute`,
	},
	ban: {
		title: "封禁用户",
		description: (u) => `确定封禁 ${u}？封禁后该用户将无法访问论坛。`,
		confirmText: "封禁",
		variant: "destructive",
		endpoint: (id) => `/api/v1/moderation/users/${id}/ban`,
	},
	unban: {
		title: "解除封禁",
		description: (u) => `确定解除 ${u} 的封禁？该用户将恢复论坛访问权限。`,
		confirmText: "解除封禁",
		variant: "default",
		endpoint: (id) => `/api/v1/moderation/users/${id}/unban`,
	},
	nuke: {
		title: "封禁并删除内容",
		description: (u) => `确定封禁 ${u} 并删除其所有内容？此操作不可撤销！`,
		confirmText: "封禁并删除",
		variant: "destructive",
		endpoint: (id) => `/api/v1/moderation/users/${id}/nuke`,
	},
};

export interface UseUserModActionsOptions {
	userId: number;
	enabled: boolean;
	/** Called after a successful action. Return `false` to skip status refetch (e.g. redirect on nuke). */
	onAfterSuccess?: (
		action: Exclude<ModAction, null>,
	) => Promise<boolean | undefined> | boolean | undefined;
}

export function useUserModActions({ userId, enabled, onAfterSuccess }: UseUserModActionsOptions) {
	const toast = useForumToast();
	const [userStatus, setUserStatus] = useState<number | null>(null);
	const [statusError, setStatusError] = useState<string | null>(null);
	const [modAction, setModAction] = useState<ModAction>(null);
	const [modActionLoading, setModActionLoading] = useState(false);
	const [modActionMessage, setModActionMessage] = useState<ModActionMessage | null>(null);

	const activeUserId = useRef(userId);
	activeUserId.current = userId;
	const actionPendingRef = useRef(false);

	// biome-ignore lint/correctness/useExhaustiveDependencies: reset moderation state when target userId changes
	useEffect(() => {
		setUserStatus(null);
		setStatusError(null);
		setModAction(null);
		setModActionMessage(null);
	}, [userId]);

	const fetchUserStatus = useCallback(async () => {
		if (!enabled) return;
		setStatusError(null);
		try {
			const res = await apiClient.get<{ status: number }>(
				`/api/v1/moderation/users/${userId}/status`,
			);
			if (activeUserId.current === userId) setUserStatus(res.data.status);
		} catch {
			if (activeUserId.current === userId) setStatusError("管理状态加载失败");
		}
	}, [userId, enabled]);

	useEffect(() => {
		if (enabled && userStatus === null) {
			void fetchUserStatus();
		}
	}, [enabled, userStatus, fetchUserStatus]);

	const selectAction = useCallback((action: Exclude<ModAction, null>) => {
		setModActionMessage(null);
		setModAction(action);
	}, []);

	const executeModAction = useCallback(async () => {
		if (!modAction || userStatus === null || actionPendingRef.current) return;
		actionPendingRef.current = true;
		const action = modAction;
		const config = MOD_ACTION_CONFIG[action];
		setModActionLoading(true);
		setModActionMessage(null);
		try {
			await apiClient.post(config.endpoint(userId), {});
			setModActionMessage({ type: "success", text: `${config.title}成功` });
			toast.success(`${config.title}成功`);
			setModAction(null);

			const shouldRefetch = (await onAfterSuccess?.(action)) !== false;
			if (shouldRefetch) {
				setUserStatus(null);
				await fetchUserStatus();
			}
		} catch (err) {
			const description = err instanceof Error ? err.message : "请稍后重试";
			setModActionMessage({ type: "error", text: `${config.title}失败: ${description}` });
			toast.error({ title: `${config.title}失败`, description });
		} finally {
			actionPendingRef.current = false;
			setModActionLoading(false);
		}
	}, [modAction, userId, userStatus, fetchUserStatus, onAfterSuccess, toast]);

	return {
		userStatus,
		statusError,
		modAction,
		setModAction,
		modActionLoading,
		modActionMessage,
		actionPendingRef,
		fetchUserStatus,
		selectAction,
		executeModAction,
	};
}
