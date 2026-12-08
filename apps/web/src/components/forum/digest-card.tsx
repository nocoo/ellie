// components/forum/digest-card.tsx — Classic 4-column digest thread row (H1 refinement)
// Matches ThreadItem's exact column geometry while keeping the digest level left accent bar.

import type { Thread, ThreadBadge } from "@ellie/types";
import { decodeHighlight } from "@ellie/types";
import { Heart } from "@nocoo/basalt/icons";
import Link from "next/link";
import type { CSSProperties } from "react";
import { ThreadBadgeList } from "@/components/forum/thread-badge";
import { cn } from "@/lib/utils";
import { formatCompactNumber, formatNumber } from "@/viewmodels/shared/formatting";
import { THREAD_COL_AUTHOR, THREAD_COL_LAST_POST, ThreadPersonCell } from "./thread-person-cell";
import { ThreadRowStats } from "./thread-row-stats";
import { UserTimeMeta } from "./user-time-meta";

interface DigestCardProps {
	thread: Thread;
	badges: ThreadBadge[];
}

function getDigestBorderClass(digest: number): string {
	switch (digest) {
		case 3:
			return "border-l-forum-accent";
		case 2:
			return "border-l-primary";
		default:
			return "border-l-success";
	}
}

function getTitleStyle(highlight: number): CSSProperties | undefined {
	const style = decodeHighlight(highlight);
	if (!style) return undefined;

	const css: CSSProperties = {};
	if (style.color) css.color = style.color;
	if (style.bold) css.fontWeight = 600;
	if (style.italic) css.fontStyle = "italic";
	if (style.underline) css.textDecoration = "underline";

	return Object.keys(css).length > 0 ? css : undefined;
}

export function DigestCard({ thread, badges }: DigestCardProps) {
	const borderClass = getDigestBorderClass(thread.digest);
	const titleStyle = getTitleStyle(thread.highlight);

	const isAnonAuthor = thread.anonymousAuthor === 1 && thread.authorId === 0;
	const authorUserId = isAnonAuthor ? 0 : thread.authorId;
	const authorName = isAnonAuthor ? "匿名" : thread.authorId > 0 ? thread.authorName : "未知用户";
	const authorAvatarPath = authorUserId > 0 ? thread.authorAvatarPath : "";

	const hasLastReply =
		thread.lastPostAt > 0 &&
		(thread.replies > 0 ||
			thread.lastPosterId !== thread.authorId ||
			thread.lastPostAt !== thread.createdAt);
	const isAnonLastPoster = thread.anonymousLastPoster === 1 && thread.lastPosterId === 0;
	const lastPosterUserId = isAnonLastPoster ? 0 : thread.lastPosterId;
	const lastPosterName = isAnonLastPoster
		? "匿名"
		: thread.lastPosterId > 0
			? thread.lastPoster
			: thread.lastPoster || "未知用户";
	const lastPosterAvatarPath = lastPosterUserId > 0 ? thread.lastPosterAvatarPath : "";

	return (
		<div
			className={cn(
				"border-l-2 border-b border-basalt-border/50 last:border-b-0 transition-colors hover:bg-basalt-accent/50",
				borderClass,
			)}
			data-testid="digest-card"
		>
			{/* Desktop 4-column layout (H1) */}
			<div className="hidden sm:flex items-center">
				<div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5 py-2.5 pl-4 pr-2.5 leading-5">
					{badges.length > 0 && (
						<span className="inline-flex shrink-0 items-center gap-1">
							<ThreadBadgeList badges={badges} digestLevel={thread.digest} />
						</span>
					)}
					<Link
						href={`/threads/${thread.id}`}
						prefetch={false}
						className="forum-thread-title min-w-0 line-clamp-2 break-words text-sm font-medium leading-5 text-basalt-foreground transition-colors hover:text-basalt-primary"
						style={titleStyle}
					>
						{thread.subject}
					</Link>
					{thread.recommends > 0 && (
						<span
							className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-basalt-destructive tabular-nums"
							title={`${formatNumber(thread.recommends)} 次推荐`}
						>
							<Heart className="size-3 fill-current" aria-hidden="true" />
							<span className="sr-only">推荐 </span>
							{formatCompactNumber(thread.recommends)}
						</span>
					)}
				</div>

				<ThreadPersonCell
					userId={authorUserId}
					userName={authorName}
					avatarPath={authorAvatarPath}
					timestamp={thread.createdAt}
					className={THREAD_COL_AUTHOR}
					testId="digest-author-meta"
				/>

				<ThreadRowStats
					replies={thread.replies}
					views={thread.views}
					recommends={thread.recommends}
					variant="column"
				/>

				<ThreadPersonCell
					userId={lastPosterUserId}
					userName={lastPosterName}
					avatarPath={lastPosterAvatarPath}
					timestamp={hasLastReply ? thread.lastPostAt : 0}
					emptyText="暂无回复"
					className={cn(THREAD_COL_LAST_POST, "pr-4")}
					testId="digest-last-post-meta"
				/>
			</div>

			{/* Mobile 2-row compact layout */}
			<div className="sm:hidden px-3 py-3 space-y-1.5">
				<div className="flex flex-wrap items-center gap-1.5 leading-5">
					{badges.length > 0 && (
						<span className="inline-flex shrink-0 items-center gap-1">
							<ThreadBadgeList badges={badges} digestLevel={thread.digest} />
						</span>
					)}
					<Link
						href={`/threads/${thread.id}`}
						prefetch={false}
						className="forum-thread-title min-w-0 line-clamp-2 break-words text-sm font-medium leading-5 text-basalt-foreground transition-colors hover:text-basalt-primary"
						style={titleStyle}
					>
						{thread.subject}
					</Link>
				</div>

				<div className="flex items-center justify-between gap-2 text-xs leading-4 text-basalt-muted-foreground">
					<UserTimeMeta
						userId={authorUserId}
						userName={authorName}
						avatarPath={authorAvatarPath}
						timestamp={thread.createdAt}
						interaction="popover"
						nameMaxWidthClass="max-w-32"
					/>
					<ThreadRowStats
						replies={thread.replies}
						views={thread.views}
						recommends={thread.recommends}
						variant="inline"
					/>
				</div>
			</div>
		</div>
	);
}
