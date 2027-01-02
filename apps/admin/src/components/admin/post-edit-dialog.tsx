"use client";

import { Button, Dialog, DialogFooter, DialogHeader, DialogTitle, Label } from "@nocoo/basalt";
import { Textarea } from "@nocoo/basalt/components/textarea";
import { MessageSquare, Save } from "@nocoo/basalt/icons";
import { useCallback, useEffect, useState } from "react";
import { AdminDialogContent } from "@/components/admin/admin-dialog-content";
import type { Post, PostUpdate } from "@/viewmodels/admin/posts";
import { AdminInlineMessage } from "./admin-inline-message";

export interface PostEditDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	post: Post | null;
	loading?: boolean;
	error?: string | null;
	onSave: (id: number, data: PostUpdate) => void;
}

export function PostEditDialog({
	open,
	onOpenChange,
	post,
	loading = false,
	error,
	onSave,
}: PostEditDialogProps) {
	const [content, setContent] = useState("");

	useEffect(() => {
		if (open && post) {
			setContent(post.content);
		}
	}, [open, post]);

	const handleSave = useCallback(() => {
		if (!post || loading) return;
		onSave(post.id, { content });
	}, [post, loading, onSave, content]);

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
						<MessageSquare aria-hidden="true" className="h-4 w-4 shrink-0 text-basalt-primary" />
						编辑帖子
					</DialogTitle>
				</DialogHeader>

				{error && <AdminInlineMessage variant="error" text={error} dense />}

				<div className="min-h-0 flex-1 overflow-y-auto -m-1 p-1">
					<fieldset disabled={loading} className="grid grid-cols-1 min-w-0 gap-4">
						<div className="grid grid-cols-1 gap-2 min-w-0">
							<Label htmlFor="edit-content">内容</Label>
							<Textarea
								id="edit-content"
								value={content}
								onChange={(e) => setContent(e.target.value)}
								rows={12}
								className="min-h-48 resize-y font-mono text-sm"
							/>
						</div>
					</fieldset>
				</div>

				<DialogFooter className="shrink-0 border-t border-basalt-border/50 pt-4">
					<Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
						取消
					</Button>
					<Button onClick={handleSave} disabled={loading}>
						<Save aria-hidden="true" className="mr-2 h-4 w-4" />
						{loading ? "保存中..." : "保存更改"}
					</Button>
				</DialogFooter>
			</AdminDialogContent>
		</Dialog>
	);
}
