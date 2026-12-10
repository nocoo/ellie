"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { useForumToast } from "@/components/forum/forum-toast";
import { deleteMyPost, deletePost, editMyPost, editPost } from "@/lib/moderation-api";

export interface PostActionsState {
	editDialogOpen: boolean;
	deleteDialogOpen: boolean;
	deleting: boolean;
	deleteError: string | null;
}

export interface PostActionsCallbacks {
	handleEdit: () => void;
	handleEditClose: () => void;
	handleDeleteClick: () => void;
	handleDeleteClose: () => void;
	handleDeleteConfirm: () => Promise<void>;
}

export interface UsePostActionsReturn {
	state: PostActionsState;
	actions: PostActionsCallbacks;
}

export interface UsePostActionsOptions {
	postId: number;
	isOwnPost: boolean;
	canModerate: boolean;
	onDeleteSuccess?: () => void;
}

export function usePostActions({
	postId,
	isOwnPost,
	canModerate,
	onDeleteSuccess,
}: UsePostActionsOptions): UsePostActionsReturn {
	const router = useRouter();
	const toast = useForumToast();

	const [editDialogOpen, setEditDialogOpen] = useState(false);
	const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

	const [deleting, setDeleting] = useState(false);
	const deletingRef = useRef(false);
	const [deleteError, setDeleteError] = useState<string | null>(null);

	const handleEdit = useCallback(() => {
		setEditDialogOpen(true);
	}, []);

	const handleEditClose = useCallback(() => {
		setEditDialogOpen(false);
	}, []);

	const handleDeleteClick = useCallback(() => {
		setDeleteError(null);
		setDeleteDialogOpen(true);
	}, []);

	const handleDeleteClose = useCallback(() => {
		if (deletingRef.current) return;
		setDeleteDialogOpen(false);
	}, []);

	const handleDeleteConfirm = useCallback(async () => {
		if (deletingRef.current) return;
		deletingRef.current = true;
		setDeleting(true);
		setDeleteError(null);
		try {
			// Use user self-service API if own post, otherwise moderation API
			if (isOwnPost) {
				await deleteMyPost(postId);
			} else if (canModerate) {
				await deletePost(postId);
			} else {
				throw new Error("没有删除权限");
			}
			setDeleteDialogOpen(false);
			toast.success("回复已删除");
			if (onDeleteSuccess) {
				onDeleteSuccess();
			} else {
				router.refresh();
			}
		} catch (err) {
			const message = err instanceof Error && err.message ? err.message : "删除失败";
			setDeleteError(message);
			toast.error({ title: "删除失败", description: message });
		} finally {
			deletingRef.current = false;
			setDeleting(false);
		}
	}, [postId, isOwnPost, canModerate, router, onDeleteSuccess, toast]);

	return {
		state: {
			editDialogOpen,
			deleteDialogOpen,
			deleting,
			deleteError,
		},
		actions: {
			handleEdit,
			handleEditClose,
			handleDeleteClick,
			handleDeleteClose,
			handleDeleteConfirm,
		},
	};
}

export function getDeleteStrategy(
	isOwnPost: boolean,
	canModerate: boolean,
): "self" | "moderate" | "none" {
	if (isOwnPost) return "self";
	if (canModerate) return "moderate";
	return "none";
}

export async function executePostDelete(
	postId: number,
	strategy: "self" | "moderate",
): Promise<void> {
	if (strategy === "self") {
		await deleteMyPost(postId);
	} else {
		await deletePost(postId);
	}
}

export async function executePostEdit(
	postId: number,
	content: string,
	isOwnPost: boolean,
	canModerate: boolean,
): Promise<void> {
	if (isOwnPost) {
		await editMyPost(postId, content);
	} else if (canModerate) {
		await editPost(postId, content);
	} else {
		throw new Error("没有编辑权限");
	}
}
