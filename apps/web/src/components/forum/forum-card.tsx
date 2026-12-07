"use client";

import type { ForumTreeNode } from "@ellie/types";
import { MessageSquare, MessagesSquare, Shield } from "@nocoo/basalt/icons";
import Image from "next/image";
import Link from "next/link";
import {
	formatCount,
	formatForumCardDescription,
	hasRecentForumActivity,
	sliceInlineModerators,
} from "@/viewmodels/forum/forum-list";
import { formatDateTime, formatDateTimeMobile } from "@/viewmodels/shared/formatting";
import { ForumAvatar } from "./user-avatar";
import { UserPopover } from "./user-popover";

interface ForumCardProps {
	forum: ForumTreeNode;
	layout?: "wide" | "grid";
}

function ForumIcon({ lastPostAt }: { lastPostAt: number }) {
	const hasActivity = hasRecentForumActivity(lastPostAt);
	const label = hasActivity ? "最近 24 小时有新主题" : "最近 24 小时无新主题";
	return (
		<Image
			src={hasActivity ? "/icons/forum_new.svg" : "/icons/forum.svg"}
			alt={label}
			title={label}
			width={32}
			height={36}
			unoptimized
			className="h-9 w-8 shrink-0"
		/>
	);
}

/** Last poster avatar wrapped in a user link. Returns null when userId <= 0. */
function LastPosterAvatarLink({
	userId,
	userName,
	avatarPath,
}: {
	userId: number;
	userName: string;
	avatarPath: string;
}) {
	if (userId <= 0) return null;
	return (
		<Link href={`/users/${userId}`} prefetch={false} className="relative z-10 shrink-0">
			<ForumAvatar
				userId={userId}
				userName={userName}
				avatarPath={avatarPath}
				size="sm"
				shadow
				className="h-4 w-4 shrink-0"
			/>
		</Link>
	);
}

/** Today's new thread count badge. Returns null when count <= 0. */
function TodayThreadBadge({
	count,
	variant,
}: {
	count: number;
	variant: "parenthesized" | "plus";
}) {
	if (count <= 0) return null;
	return (
		<span className="shrink-0 text-xs font-semibold text-forum-accent tabular-nums">
			{variant === "parenthesized" ? `(${formatCount(count)})` : `+${formatCount(count)}`}
		</span>
	);
}

/** Compact inline moderator chip on Row 1 — 11px floor, preserves UserPopover without extra rows. */
function InlineModeratorChip({
	mods,
	maxVisible,
	className = "",
}: {
	mods: { id: number; name: string }[];
	maxVisible: number;
	className?: string;
}) {
	if (mods.length === 0) return null;
	const { visible, overflow } = sliceInlineModerators(mods, maxVisible);
	const allNames = mods.map((m) => m.name).join("、");
	return (
		<span
			className={`relative z-10 inline-flex h-[18px] max-w-[168px] shrink-0 items-center gap-1 overflow-hidden rounded-full border border-basalt-border/60 bg-basalt-muted/60 px-1.5 text-[11px] leading-4 text-basalt-muted-foreground${className ? ` ${className}` : ""}`}
			title={`版主：${allNames}`}
			data-testid="forum-meta-版主"
		>
			<Shield className="size-2.5 shrink-0 opacity-75" aria-hidden="true" />
			<span className="sr-only">版主 </span>
			{visible.map((mod, idx) => (
				<span key={mod.id} className="inline-flex min-w-0 items-center gap-1">
					{idx > 0 && <span className="text-basalt-muted-foreground/50">·</span>}
					<UserPopover userId={mod.id}>
						<span className="cursor-pointer truncate hover:text-basalt-primary hover:underline">
							{mod.name}
						</span>
					</UserPopover>
				</span>
			))}
			{overflow > 0 && <span className="shrink-0 opacity-75">+{overflow}</span>}
		</span>
	);
}

/** Inline compact sub-forum pills rendered alongside Row 2 description (11px). */
function CompactSubForumChips({ forums }: { forums: { id: number; name: string }[] }) {
	if (forums.length === 0) return null;
	return (
		<span
			className="relative z-10 inline-flex shrink-0 items-center gap-1"
			data-testid="forum-meta-子版面"
		>
			<span className="sr-only">子版面 </span>
			{forums.map((sub) => (
				<Link
					key={sub.id}
					href={`/forums/${sub.id}`}
					prefetch={false}
					className="rounded bg-basalt-primary/10 px-1.5 py-px text-[11px] font-medium leading-4 whitespace-nowrap text-basalt-primary transition-colors hover:bg-basalt-primary/15"
				>
					{sub.name}
				</Link>
			))}
		</span>
	);
}

function LastPostPreview({ forum }: { forum: ForumTreeNode }) {
	if (forum.lastPostAt <= 0) {
		return (
			<div className="min-w-0 text-xs leading-5 text-basalt-muted-foreground/60">暂无最新主题</div>
		);
	}
	return (
		<div className="flex min-w-0 flex-col gap-0.5 text-xs leading-5 text-basalt-muted-foreground">
			<Link
				href={`/threads/${forum.lastThreadId}`}
				prefetch={false}
				className="relative z-10 truncate text-forum-link hover:underline"
			>
				{forum.lastThreadSubject || "最新主题"}
			</Link>
			<span
				className="flex min-w-0 items-center gap-1 text-xs leading-5"
				data-testid="last-post-meta"
			>
				<span className="shrink-0 whitespace-nowrap tabular-nums" data-testid="last-post-date">
					{formatDateTime(forum.lastPostAt)}
				</span>
				<LastPosterAvatarLink
					userId={forum.lastPosterId}
					userName={forum.lastPoster}
					avatarPath={forum.lastPosterAvatarPath}
				/>
				{forum.lastPosterId > 0 ? (
					<Link
						href={`/users/${forum.lastPosterId}`}
						prefetch={false}
						className="relative z-10 min-w-0 truncate text-forum-link hover:underline"
						data-testid="last-poster-link"
					>
						{forum.lastPoster}
					</Link>
				) : (
					<span className="min-w-0 truncate text-forum-link">{forum.lastPoster}</span>
				)}
			</span>
		</div>
	);
}

function MobileLastPostLine({ forum }: { forum: ForumTreeNode }) {
	if (forum.lastPostAt <= 0) {
		return (
			<div
				className="mt-1 flex items-center text-xs leading-5 text-basalt-muted-foreground"
				data-testid="mobile-last-post-empty"
			>
				<span className="min-w-0 truncate">暂无最新主题</span>
			</div>
		);
	}
	const hasAvatar = forum.lastPosterId > 0;
	return (
		<div
			className="mt-1 flex min-w-0 items-center gap-1.5 text-xs leading-5 text-basalt-muted-foreground"
			data-testid="mobile-last-post-row"
		>
			<Link
				href={`/threads/${forum.lastThreadId}`}
				prefetch={false}
				className="relative z-10 min-w-0 flex-1 truncate text-forum-link hover:underline"
				data-testid="mobile-last-thread-link"
			>
				{forum.lastThreadSubject || "最新主题"}
			</Link>
			<span className="flex max-w-[42%] min-w-0 shrink-0 items-center gap-1">
				{hasAvatar && (
					<span className="relative z-10 shrink-0">
						<ForumAvatar
							userId={forum.lastPosterId}
							userName={forum.lastPoster}
							avatarPath={forum.lastPosterAvatarPath}
							size="sm"
							className="h-4 w-4 shrink-0"
						/>
					</span>
				)}
				{hasAvatar ? (
					<Link
						href={`/users/${forum.lastPosterId}`}
						prefetch={false}
						className="relative z-10 min-w-0 truncate text-forum-link hover:underline"
						data-testid="mobile-last-poster-link"
					>
						{forum.lastPoster}
					</Link>
				) : (
					<span className="min-w-0 truncate text-forum-link" data-testid="mobile-last-poster-link">
						{forum.lastPoster}
					</span>
				)}
				<span
					className="shrink-0 whitespace-nowrap tabular-nums"
					data-testid="mobile-last-post-date"
				>
					{formatDateTimeMobile(forum.lastPostAt)}
				</span>
			</span>
		</div>
	);
}

// ---------------------------------------------------------------------------
// Wide layout — locked 2-row rhythm, separate right-aligned thread/post cols,
// heritage ForumIcon, stretched whole-card hit area, plain-text description
// ---------------------------------------------------------------------------

function ForumCardWide({ forum }: { forum: ForumTreeNode }) {
	const description = formatForumCardDescription(forum.description);
	const hasSecondary = Boolean(description) || forum.children.length > 0;

	return (
		<div
			className="relative transition-colors hover:bg-basalt-accent/60 focus-within:ring-2 focus-within:ring-basalt-primary/50 focus-within:ring-inset"
			data-testid="forum-card"
		>
			<div className="hidden min-h-[64px] items-center gap-x-4 px-4 py-3 sm:grid sm:grid-cols-[36px_minmax(0,1fr)_80px_92px] lg:grid-cols-[36px_minmax(0,1fr)_80px_92px_240px]">
				<div className="flex justify-center">
					<ForumIcon lastPostAt={forum.lastPostAt} />
				</div>

				<div className="flex min-w-0 flex-col gap-0.5">
					<div className="flex min-w-0 items-center gap-2 leading-5">
						<Link
							href={`/forums/${forum.id}`}
							prefetch={false}
							className="truncate text-sm font-bold leading-5 text-basalt-foreground transition-colors after:absolute after:inset-0 after:content-[''] hover:text-basalt-primary"
						>
							{forum.name}
						</Link>
						<TodayThreadBadge count={forum.todayThreads} variant="parenthesized" />
						<InlineModeratorChip mods={forum.moderatorList ?? []} maxVisible={2} />
					</div>
					<div className="flex min-w-0 items-center gap-2 leading-5">
						{description ? (
							<span
								className="min-w-0 flex-1 truncate text-xs text-basalt-muted-foreground"
								title={description}
							>
								{description}
							</span>
						) : !hasSecondary ? (
							<span className="text-xs text-basalt-muted-foreground/45">暂无版块简介</span>
						) : null}
						<CompactSubForumChips forums={forum.children} />
					</div>
				</div>

				<div
					className="inline-flex items-center justify-end gap-1 whitespace-nowrap text-xs font-medium leading-5 text-basalt-foreground tabular-nums"
					title="主题"
					data-testid="forum-stats-desktop"
				>
					<MessagesSquare
						className="size-3 shrink-0 text-basalt-muted-foreground opacity-75"
						aria-hidden="true"
					/>
					<span className="sr-only">主题 </span>
					{formatCount(forum.threads)}
				</div>

				<div
					className="inline-flex items-center justify-end gap-1 whitespace-nowrap text-xs leading-5 text-basalt-muted-foreground tabular-nums"
					title="帖子"
					data-testid="forum-stats-posts"
				>
					<MessageSquare className="size-3 shrink-0 opacity-75" aria-hidden="true" />
					<span className="sr-only">帖子 </span>
					{formatCount(forum.posts)}
				</div>

				<div className="hidden min-w-0 lg:block">
					<LastPostPreview forum={forum} />
				</div>
			</div>

			<div className="flex items-start gap-2.5 px-4 py-3 sm:hidden">
				<div className="mt-0.5 shrink-0">
					<ForumIcon lastPostAt={forum.lastPostAt} />
				</div>
				<div className="min-w-0 flex-1">
					<div className="flex flex-nowrap items-baseline gap-2 leading-5">
						<Link
							href={`/forums/${forum.id}`}
							prefetch={false}
							className="min-w-0 truncate text-sm font-bold leading-5 text-basalt-foreground transition-colors after:absolute after:inset-0 after:content-[''] hover:text-basalt-primary"
						>
							{forum.name}
						</Link>
						<TodayThreadBadge count={forum.todayThreads} variant="plus" />
					</div>
					<MobileLastPostLine forum={forum} />
				</div>
			</div>
		</div>
	);
}

// ---------------------------------------------------------------------------
// Grid layout — locked 2-row equal-height cell for 2-col panel (>10 children)
// ---------------------------------------------------------------------------

function ForumCardGrid({ forum }: { forum: ForumTreeNode }) {
	const description = formatForumCardDescription(forum.description);
	const titleTooltip = description ? `${forum.name} — ${description}` : forum.name;

	return (
		<div
			className="relative flex h-full min-h-[66px] items-center gap-2.5 px-4 py-2.5 transition-colors hover:bg-basalt-accent/60 focus-within:ring-2 focus-within:ring-basalt-primary/50 focus-within:ring-inset"
			data-testid="forum-card"
		>
			<div className="shrink-0">
				<ForumIcon lastPostAt={forum.lastPostAt} />
			</div>

			<div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
				<div
					className="flex flex-nowrap items-center gap-2 leading-5 sm:grid sm:grid-cols-[minmax(0,1fr)_124px]"
					data-testid="grid-row1"
				>
					<div className="flex min-w-0 items-center gap-1.5">
						<Link
							href={`/forums/${forum.id}`}
							prefetch={false}
							title={titleTooltip}
							className="min-w-0 truncate text-sm font-bold leading-5 text-basalt-foreground transition-colors after:absolute after:inset-0 after:content-[''] hover:text-basalt-primary"
						>
							{forum.name}
						</Link>
						<TodayThreadBadge count={forum.todayThreads} variant="plus" />
						<InlineModeratorChip
							mods={forum.moderatorList ?? []}
							maxVisible={1}
							className="hidden max-w-[96px] sm:inline-flex"
						/>
					</div>

					<div
						className="hidden items-center gap-1 text-xs leading-5 text-basalt-muted-foreground tabular-nums sm:grid sm:grid-cols-[54px_66px]"
						data-testid="grid-stats-row"
					>
						<span
							className="inline-flex items-center justify-end gap-1 whitespace-nowrap font-medium text-basalt-foreground"
							title="主题"
							data-testid="forum-stats-inline"
						>
							<MessagesSquare
								className="size-3 shrink-0 text-basalt-muted-foreground opacity-75"
								aria-hidden="true"
							/>
							<span className="sr-only">主题 </span>
							{formatCount(forum.threads)}
						</span>
						<span
							className="inline-flex items-center justify-end gap-1 whitespace-nowrap"
							title="帖子"
						>
							<MessageSquare className="size-3 shrink-0 opacity-75" aria-hidden="true" />
							<span className="sr-only">帖子 </span>
							{formatCount(forum.posts)}
						</span>
					</div>
				</div>

				<div
					className="hidden min-w-0 items-center gap-1.5 text-xs leading-5 text-basalt-muted-foreground sm:flex"
					data-testid="grid-last-post-row"
				>
					{forum.lastPostAt > 0 ? (
						<>
							<Link
								href={`/threads/${forum.lastThreadId}`}
								prefetch={false}
								className="relative z-10 min-w-0 flex-1 truncate text-forum-link hover:underline"
								data-testid="grid-last-thread-link"
							>
								{forum.lastThreadSubject || "最新主题"}
							</Link>
							<LastPosterAvatarLink
								userId={forum.lastPosterId}
								userName={forum.lastPoster}
								avatarPath={forum.lastPosterAvatarPath}
							/>
							{forum.lastPosterId > 0 ? (
								<Link
									href={`/users/${forum.lastPosterId}`}
									prefetch={false}
									className="relative z-10 max-w-[35%] min-w-0 shrink-0 truncate text-basalt-muted-foreground hover:text-basalt-primary hover:underline"
									data-testid="last-poster-link-grid"
								>
									{forum.lastPoster}
								</Link>
							) : (
								<span className="max-w-[35%] min-w-0 shrink-0 truncate">{forum.lastPoster}</span>
							)}
						</>
					) : (
						<span className="min-w-0 truncate text-basalt-muted-foreground/60">暂无最新主题</span>
					)}
				</div>

				<div className="sm:hidden">
					<MobileLastPostLine forum={forum} />
				</div>
			</div>
		</div>
	);
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export function ForumCard({ forum, layout = "wide" }: ForumCardProps) {
	return layout === "grid" ? <ForumCardGrid forum={forum} /> : <ForumCardWide forum={forum} />;
}
