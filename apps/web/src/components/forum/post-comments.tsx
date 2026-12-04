// components/forum/post-comments.tsx — Post comments (点评) display and input
// Shows comments under a post with ability to add new ones

"use client";

import type { PostComment } from "@ellie/types";
import { Button } from "@nocoo/basalt/components/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@nocoo/basalt/components/dialog";
import { Label } from "@nocoo/basalt/components/label";
import { Textarea } from "@nocoo/basalt/components/textarea";
import { Loader2, MessageCircle, Send } from "@nocoo/basalt/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { apiClient } from "@/lib/api-client";
import { ApiError } from "@/lib/api-error";
import { handleSubmitShortcut } from "@/lib/composer-keyboard";
import { writeGatePreflight } from "@/viewmodels/forum/write-gate";
import { useForumToast } from "./forum-toast";
import { ForumAvatar } from "./user-avatar";

interface PostCommentsProps {
	postId: number;
	threadClosed?: boolean;
	isLoggedIn: boolean;
	/** Fresh comments returned with the thread context. */
	initialComments: PostComment[] | null;
	commentLoadError?: "load_failed" | "too_large" | null;
	/** External dialog state control */
	dialogOpen?: boolean;
	onDialogOpenChange?: (open: boolean) => void;
}

interface CommentDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	postId: number;
	onSuccess: (newComment: PostComment) => void;
}

function formatCommentTime(timestamp: number): string {
	const date = new Date(timestamp * 1000);
	return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function CommentDialog({ open, onOpenChange, postId, onSuccess }: CommentDialogProps) {
	const fieldId = useId();
	const errorId = useId();
	const [content, setContent] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const submittingRef = useRef(false);
	const [error, setError] = useState<string | null>(null);
	const toast = useForumToast();

	useEffect(() => {
		if (open && !submittingRef.current) setError(null);
	}, [open]);

	const handleSubmit = useCallback(async () => {
		if (submittingRef.current) return;
		if (!content.trim()) {
			setError("请输入点评内容");
			return;
		}

		submittingRef.current = true;
		setSubmitting(true);
		setError(null);

		try {
			const response = await apiClient.post<PostComment>("/api/v1/post-comments", {
				postId,
				content: content.trim(),
			});
			setContent("");
			onOpenChange(false);
			onSuccess(response.data);
			toast.success("点评已发送");
		} catch (err) {
			const message = err instanceof ApiError ? err.message : "发送失败，请稍后重试";
			setError(message);
			toast.error({ title: "点评发送失败", description: message });
		} finally {
			submittingRef.current = false;
			setSubmitting(false);
		}
	}, [content, postId, onOpenChange, onSuccess, toast]);

	return (
		<Dialog open={open} onOpenChange={(next) => !submittingRef.current && onOpenChange(next)}>
			<DialogContent className="max-w-md" aria-busy={submitting}>
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2">
						<MessageCircle className="h-5 w-5" aria-hidden="true" />
						发表点评
					</DialogTitle>
				</DialogHeader>
				<div className="space-y-4">
					<div className="space-y-1">
						<Label htmlFor={fieldId}>点评内容</Label>
						<Textarea
							id={fieldId}
							placeholder="写下你的点评（最多255字）"
							value={content}
							onChange={(e) => setContent(e.target.value)}
							maxLength={255}
							rows={3}
							disabled={submitting}
							aria-invalid={error !== null || undefined}
							aria-describedby={error ? errorId : undefined}
							aria-keyshortcuts="Control+Enter Meta+Enter"
							onKeyDown={(event) => {
								handleSubmitShortcut(event.nativeEvent, () => {
									void handleSubmit();
								});
							}}
						/>
						<div className="flex items-center justify-between gap-3 text-xs text-basalt-muted-foreground">
							<span>Enter 换行，Ctrl/⌘+Enter 发送</span>
							<span>{content.length}/255</span>
						</div>
					</div>
					{error && (
						<p id={errorId} role="alert" className="text-sm text-basalt-destructive">
							{error}
						</p>
					)}
					<div className="flex justify-end gap-2">
						<Button
							variant="outline"
							onClick={() => {
								if (submittingRef.current) return;
								onOpenChange(false);
							}}
							disabled={submitting}
						>
							取消
						</Button>
						<Button
							onClick={() => void handleSubmit()}
							disabled={submitting}
							aria-busy={submitting}
						>
							{submitting ? (
								<Loader2 className="h-4 w-4 animate-spin mr-1" aria-hidden="true" />
							) : (
								<Send className="h-4 w-4 mr-1" aria-hidden="true" />
							)}
							{submitting ? "发送中" : "发送"}
						</Button>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}

export function PostComments({
	postId,
	threadClosed,
	isLoggedIn,
	initialComments,
	commentLoadError,
	dialogOpen: externalDialogOpen,
	onDialogOpenChange,
}: PostCommentsProps) {
	const [comments, setComments] = useState<PostComment[]>(initialComments ?? []);
	const [internalDialogOpen, setInternalDialogOpen] = useState(false);
	const [expanded, setExpanded] = useState(false);
	const commentGateRef = useRef(false);
	const [commentGateBusy, setCommentGateBusy] = useState(false);
	const router = useRouter();

	useEffect(() => {
		if (initialComments !== null) setComments(initialComments);
	}, [initialComments]);

	// Use external dialog state if provided, otherwise use internal
	const dialogOpen = externalDialogOpen ?? internalDialogOpen;
	const setDialogOpen = onDialogOpenChange ?? setInternalDialogOpen;

	const handleCommentSuccess = useCallback(
		(newComment: PostComment) => {
			setComments((previous) => {
				const byId = new Map(previous.map((comment) => [comment.id, comment]));
				byId.set(newComment.id, newComment);
				return [...byId.values()].sort(
					(left, right) => left.createdAt - right.createdAt || left.id - right.id,
				);
			});
			setExpanded(true);
			router.refresh();
		},
		[router],
	);

	const loadErrorAlert = commentLoadError ? (
		<div role="alert" className="py-1.5 text-xs text-basalt-destructive">
			{commentLoadError === "too_large" ? "点评数据过多，无法一次加载" : "点评加载失败"}
			<button
				type="button"
				onClick={() => router.refresh()}
				className="ml-2 text-forum-link hover:underline"
			>
				刷新重试
			</button>
		</div>
	) : null;

	if (comments.length === 0) {
		return (
			<>
				{loadErrorAlert}
				<CommentDialog
					open={dialogOpen}
					onOpenChange={setDialogOpen}
					postId={postId}
					onSuccess={handleCommentSuccess}
				/>
			</>
		);
	}

	// Determine which comments to show
	const MAX_COLLAPSED = 3;
	const visibleComments = expanded ? comments : comments.slice(0, MAX_COLLAPSED);
	const hasMore = comments.length > MAX_COLLAPSED;

	return (
		<div className="border-t border-dashed border-basalt-border">
			{loadErrorAlert}
			{/* Header - theme-aware colors */}
			<div className="flex items-center justify-between px-3 py-1.5 bg-basalt-muted/30">
				<span className="text-xs text-basalt-muted-foreground font-medium flex items-center gap-1">
					<MessageCircle className="h-3.5 w-3.5" />
					点评
				</span>
				{!threadClosed && isLoggedIn && (
					<button
						type="button"
						disabled={commentGateBusy}
						aria-busy={commentGateBusy}
						onClick={async () => {
							if (commentGateRef.current) return;
							commentGateRef.current = true;
							setCommentGateBusy(true);
							try {
								if (await writeGatePreflight(null, "comment")) return;
								setDialogOpen(true);
							} finally {
								commentGateRef.current = false;
								setCommentGateBusy(false);
							}
						}}
						className="text-xs text-forum-link hover:underline cursor-pointer disabled:opacity-50"
					>
						+ 添加点评
					</button>
				)}
			</div>

			{/* Comment list */}
			<div className="divide-y divide-basalt-border/50">
				{visibleComments.map((comment) => (
					<div key={comment.id} className="px-3 py-1.5 flex items-center gap-2 text-xs">
						<Link href={`/users/${comment.authorId}`} prefetch={false} className="flex-shrink-0">
							<ForumAvatar
								userId={comment.authorId}
								userName={comment.authorName}
								avatarPath={comment.authorAvatarPath}
								size="sm"
							/>
						</Link>
						<Link
							href={`/users/${comment.authorId}`}
							prefetch={false}
							className="font-medium text-forum-link hover:underline flex-shrink-0"
						>
							{comment.authorName}
						</Link>
						<span className="text-forum-text break-all">{comment.content}</span>
						<span
							className="text-xs text-basalt-muted-foreground flex-shrink-0 ml-auto"
							data-testid="post-comment-time"
						>
							{formatCommentTime(comment.createdAt)}
						</span>
					</div>
				))}
			</div>

			{/* Expand/collapse */}
			{hasMore && (
				<button
					type="button"
					onClick={() => setExpanded(!expanded)}
					className="w-full text-center text-xs text-forum-link hover:underline py-1.5 bg-basalt-muted/30 cursor-pointer"
				>
					{expanded ? "收起" : `查看全部 ${comments.length} 条点评`}
				</button>
			)}

			<CommentDialog
				open={dialogOpen}
				onOpenChange={setDialogOpen}
				postId={postId}
				onSuccess={handleCommentSuccess}
			/>
		</div>
	);
}
