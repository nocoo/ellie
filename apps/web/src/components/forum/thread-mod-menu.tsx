"use client";

// components/forum/thread-mod-menu.tsx — Single grouped moderation dropdown menu
// Placed once in the thread ForumPageHeader actions area (Plan B).

import { Button } from "@nocoo/basalt/components/button";
import { ConfirmDialog } from "@nocoo/basalt/components/confirm-dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@nocoo/basalt/components/dropdown-menu";
import {
	ArrowRight,
	BookmarkPlus,
	ChevronDown,
	Highlighter,
	Lock,
	LockOpen,
	Pin,
	Shield,
	Star,
	Trash2,
} from "@nocoo/basalt/icons";
import { DropdownMenuSeparator } from "@nocoo/basalt/primitives/dropdown-menu";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { useForumToast } from "@/components/forum/forum-toast";
import { ApiError } from "@/lib/api-client";
import {
	deleteThread,
	type HighlightOptions,
	moveThread,
	recommendThread,
	type StickyLevel,
	setThreadClosed,
	setThreadDigest,
	setThreadHighlight,
	setThreadSticky,
	unrecommendThread,
} from "@/lib/moderation-api";
import { DigestDialog } from "./digest-dialog";
import { HighlightDialog } from "./highlight-dialog";
import { MoveDialog } from "./move-dialog";
import { StickyDialog } from "./sticky-dialog";

interface ThreadModMenuProps {
	threadId: number;
	forumId: number;
	/** Current sticky level (0=none, 1=forum, 2=global) */
	sticky: number;
	/** Current digest level (0-3) */
	digest: number;
	/** Current highlight value */
	highlight: number;
	/** Is thread currently closed? */
	closed: boolean;
	/** Whether thread is currently in its forum's recommended allowlist */
	isRecommended: boolean;
	/** Can user manage thread (sticky/highlight/digest/close/recommend)? */
	canManageThread: boolean;
	/** Can user move thread? (SuperMod/Admin only) */
	canMoveThread: boolean;
	/** Can user delete thread? (SuperMod/Admin or author) */
	canDeleteThread: boolean;
}

function StatusPill({ children }: { children: string }) {
	return (
		<span className="ml-auto rounded-full bg-basalt-primary/10 px-1.5 py-0.5 text-[11px] font-medium leading-none text-basalt-primary">
			{children}
		</span>
	);
}

function stickyLabel(level: number): string | null {
	if (level >= 2) return "全局置顶";
	if (level === 1) return "已置顶";
	return null;
}

function digestLabel(level: number): string | null {
	if (level <= 0) return null;
	return `精华 ${"I".repeat(Math.min(level, 3))}`;
}

export function ThreadModMenu({
	threadId,
	forumId,
	sticky,
	digest,
	highlight,
	closed,
	isRecommended,
	canManageThread,
	canMoveThread,
	canDeleteThread,
}: ThreadModMenuProps) {
	const router = useRouter();
	const toast = useForumToast();
	const [loading, setLoading] = useState(false);
	const loadingRef = useRef(false);
	const [error, setError] = useState<string | null>(null);

	const [stickyDialogOpen, setStickyDialogOpen] = useState(false);
	const [highlightDialogOpen, setHighlightDialogOpen] = useState(false);
	const [digestDialogOpen, setDigestDialogOpen] = useState(false);
	const [moveDialogOpen, setMoveDialogOpen] = useState(false);
	const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

	const handleToggleClose = useCallback(async () => {
		if (loadingRef.current) return;
		loadingRef.current = true;
		setLoading(true);
		setError(null);
		try {
			await setThreadClosed(threadId, !closed);
			toast.success(closed ? "主题已解锁" : "主题已关闭");
			router.refresh();
		} catch (err) {
			const message = err instanceof ApiError ? err.message : "操作失败";
			setError(message);
			toast.error({ title: closed ? "解锁失败" : "关闭失败", description: message });
		} finally {
			loadingRef.current = false;
			setLoading(false);
		}
	}, [threadId, closed, router, toast]);

	const handleToggleRecommend = useCallback(async () => {
		if (loadingRef.current) return;
		loadingRef.current = true;
		setLoading(true);
		setError(null);
		try {
			if (isRecommended) {
				await unrecommendThread(threadId);
				toast.success("已取消推荐");
			} else {
				await recommendThread(threadId);
				toast.success("已设为推荐");
			}
			router.refresh();
		} catch (err) {
			const message = err instanceof ApiError ? err.message : "操作失败";
			setError(message);
			toast.error({
				title: isRecommended ? "取消推荐失败" : "推荐失败",
				description: message,
			});
		} finally {
			loadingRef.current = false;
			setLoading(false);
		}
	}, [threadId, isRecommended, router, toast]);

	const handleStickyChange = useCallback(
		async (level: StickyLevel) => {
			if (loadingRef.current) return;
			loadingRef.current = true;
			setLoading(true);
			setError(null);
			try {
				await setThreadSticky(threadId, level);
				setStickyDialogOpen(false);
				toast.success("置顶已更新");
				router.refresh();
			} catch (err) {
				const message = err instanceof ApiError ? err.message : "操作失败";
				setError(message);
				toast.error({ title: "置顶失败", description: message });
			} finally {
				loadingRef.current = false;
				setLoading(false);
			}
		},
		[threadId, router, toast],
	);

	const handleDigestChange = useCallback(
		async (level: number) => {
			if (loadingRef.current) return;
			loadingRef.current = true;
			setLoading(true);
			setError(null);
			try {
				await setThreadDigest(threadId, level);
				setDigestDialogOpen(false);
				toast.success("精华已更新");
				router.refresh();
			} catch (err) {
				const message = err instanceof ApiError ? err.message : "操作失败";
				setError(message);
				toast.error({ title: "精华设置失败", description: message });
			} finally {
				loadingRef.current = false;
				setLoading(false);
			}
		},
		[threadId, router, toast],
	);

	const handleHighlightChange = useCallback(
		async (options: HighlightOptions) => {
			if (loadingRef.current) return;
			loadingRef.current = true;
			setLoading(true);
			setError(null);
			try {
				await setThreadHighlight(threadId, options);
				setHighlightDialogOpen(false);
				toast.success("高亮已更新");
				router.refresh();
			} catch (err) {
				const message = err instanceof ApiError ? err.message : "操作失败";
				setError(message);
				toast.error({ title: "高亮设置失败", description: message });
			} finally {
				loadingRef.current = false;
				setLoading(false);
			}
		},
		[threadId, router, toast],
	);

	const handleMove = useCallback(
		async (targetForumId: number) => {
			if (loadingRef.current) return;
			loadingRef.current = true;
			setLoading(true);
			setError(null);
			try {
				await moveThread(threadId, targetForumId);
				setMoveDialogOpen(false);
				toast.success("主题已移动");
				router.refresh();
			} catch (err) {
				const message = err instanceof ApiError ? err.message : "操作失败";
				setError(message);
				toast.error({ title: "移动失败", description: message });
			} finally {
				loadingRef.current = false;
				setLoading(false);
			}
		},
		[threadId, router, toast],
	);

	const handleDeleteClick = useCallback(() => {
		setError(null);
		setDeleteDialogOpen(true);
	}, []);

	const handleDeleteConfirm = useCallback(async () => {
		if (loadingRef.current) return;
		loadingRef.current = true;
		setLoading(true);
		setError(null);
		try {
			await deleteThread(threadId);
			setDeleteDialogOpen(false);
			toast.success("主题已删除");
			router.push(`/forums/${forumId}`);
		} catch (err) {
			const message = err instanceof ApiError ? err.message : "删除失败";
			setError(message);
			toast.error({ title: "删除失败", description: message });
			loadingRef.current = false;
			setLoading(false);
		}
	}, [threadId, forumId, router, toast]);

	if (!canManageThread && !canMoveThread && !canDeleteThread) {
		return null;
	}

	const activeCount = [sticky > 0, highlight > 0, digest > 0, isRecommended, closed].filter(
		Boolean,
	).length;
	const stickyBadge = stickyLabel(sticky);
	const digestBadge = digestLabel(digest);
	const hasUpperSection = canManageThread || canMoveThread;

	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="outline"
						size="sm"
						disabled={loading}
						data-testid="thread-mod-menu-trigger"
						className="h-8 gap-1.5 px-2.5 text-xs text-basalt-muted-foreground hover:text-basalt-foreground"
					>
						<Shield className="size-3.5" aria-hidden="true" />
						<span>管理{canManageThread && activeCount > 0 ? ` (${activeCount})` : ""}</span>
						<ChevronDown className="size-3.5 opacity-70" aria-hidden="true" />
					</Button>
				</DropdownMenuTrigger>

				<DropdownMenuContent align="end" className="min-w-[208px]">
					{canManageThread && (
						<>
							<div className="px-2 py-1 text-[11px] font-medium text-basalt-muted-foreground">
								展示与推荐
							</div>
							<DropdownMenuItem onClick={() => setStickyDialogOpen(true)} disabled={loading}>
								<Pin className="size-3.5" aria-hidden="true" />
								<span>置顶</span>
								{stickyBadge && <StatusPill>{stickyBadge}</StatusPill>}
							</DropdownMenuItem>
							<DropdownMenuItem onClick={() => setHighlightDialogOpen(true)} disabled={loading}>
								<Highlighter className="size-3.5" aria-hidden="true" />
								<span>高亮</span>
								{highlight > 0 && <StatusPill>已高亮</StatusPill>}
							</DropdownMenuItem>
							<DropdownMenuItem onClick={() => setDigestDialogOpen(true)} disabled={loading}>
								<Star className="size-3.5" aria-hidden="true" />
								<span>精华</span>
								{digestBadge && <StatusPill>{digestBadge}</StatusPill>}
							</DropdownMenuItem>
							<DropdownMenuItem onClick={handleToggleRecommend} disabled={loading}>
								<BookmarkPlus className="size-3.5" aria-hidden="true" />
								<span>{isRecommended ? "取消推荐" : "设为推荐"}</span>
								{isRecommended && (
									<span
										className="ml-auto size-1.5 rounded-full bg-basalt-primary"
										aria-hidden="true"
									/>
								)}
							</DropdownMenuItem>
							<DropdownMenuSeparator />
						</>
					)}

					{hasUpperSection && (
						<>
							<div className="px-2 py-1 text-[11px] font-medium text-basalt-muted-foreground">
								流转与状态
							</div>
							{canManageThread && (
								<DropdownMenuItem onClick={handleToggleClose} disabled={loading}>
									{closed ? (
										<LockOpen className="size-3.5" aria-hidden="true" />
									) : (
										<Lock className="size-3.5" aria-hidden="true" />
									)}
									<span>{closed ? "解锁主题" : "关闭主题"}</span>
									{closed && <StatusPill>已关闭</StatusPill>}
								</DropdownMenuItem>
							)}
							{canMoveThread && (
								<DropdownMenuItem onClick={() => setMoveDialogOpen(true)} disabled={loading}>
									<ArrowRight className="size-3.5" aria-hidden="true" />
									<span>移动到版块…</span>
								</DropdownMenuItem>
							)}
						</>
					)}

					{canDeleteThread && (
						<>
							{hasUpperSection && <DropdownMenuSeparator />}
							<DropdownMenuItem
								onClick={handleDeleteClick}
								disabled={loading}
								className="text-basalt-destructive focus:text-basalt-destructive"
							>
								<Trash2 className="size-3.5" aria-hidden="true" />
								<span>删除主题</span>
							</DropdownMenuItem>
						</>
					)}
				</DropdownMenuContent>
			</DropdownMenu>

			<StickyDialog
				open={stickyDialogOpen}
				onOpenChange={setStickyDialogOpen}
				currentLevel={sticky}
				onConfirm={handleStickyChange}
				loading={loading}
			/>
			<HighlightDialog
				open={highlightDialogOpen}
				onOpenChange={setHighlightDialogOpen}
				currentHighlight={highlight}
				onConfirm={handleHighlightChange}
				loading={loading}
			/>
			<DigestDialog
				open={digestDialogOpen}
				onOpenChange={setDigestDialogOpen}
				currentLevel={digest}
				onConfirm={handleDigestChange}
				loading={loading}
			/>
			<MoveDialog
				open={moveDialogOpen}
				onOpenChange={setMoveDialogOpen}
				currentForumId={forumId}
				onConfirm={handleMove}
				loading={loading}
			/>
			<ConfirmDialog
				open={deleteDialogOpen}
				onOpenChange={setDeleteDialogOpen}
				title="删除主题"
				description={error ?? "确定要删除这个主题吗？此操作无法撤销，所有回复将被一同删除。"}
				confirmLabel="删除"
				cancelLabel="取消"
				variant="destructive"
				loading={loading}
				onConfirm={handleDeleteConfirm}
			/>
		</>
	);
}
