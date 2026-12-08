"use client";

// components/forum/thread-item.tsx — Classic 4-column thread row (H1 refinement)
// Desktop: Icon | Subject | Author (16px avatar + name / time) | Stats (2-row) | Last Post (16px avatar + name / time)
// Mobile: 2-row compact layout (Icon + subject on row 1, UserTimeMeta + inline stats on row 2)

import { Heart } from "@nocoo/basalt/icons";
import Link from "next/link";
import { DigestIcon } from "@/components/forum/digest-icon";
import { cn } from "@/lib/utils";
import { highlightStyle, type ThreadDisplayItem } from "@/viewmodels/forum/thread-list";
import { formatCompactNumber, formatNumber } from "@/viewmodels/shared/formatting";
import { ThreadBadgeList } from "./thread-badge";
import { ThreadInlinePages } from "./thread-inline-pages";
import { THREAD_COL_AUTHOR, THREAD_COL_LAST_POST, ThreadPersonCell } from "./thread-person-cell";
import { ThreadRowIcon } from "./thread-row-icon";
import { ThreadRowStats } from "./thread-row-stats";
import { UserTimeMeta } from "./user-time-meta";

interface ThreadItemProps {
	item: ThreadDisplayItem;
	postsPerPage: number;
	/** URL to return to when navigating back from the thread detail page. */
	returnTo?: string;
}

export function ThreadItem({ item, postsPerPage, returnTo }: ThreadItemProps) {
	const { thread, badges, highlight: hl, iconSrc, digestSrc, isGlobalAnnouncement } = item;
	const threadHref = returnTo
		? `/threads/${thread.id}?returnTo=${encodeURIComponent(returnTo)}`
		: `/threads/${thread.id}`;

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
				"border-b border-basalt-border/50 last:border-0 transition-colors hover:bg-basalt-accent/50 focus-within:ring-2 focus-within:ring-basalt-primary/50 focus-within:ring-inset",
				thread.sticky > 0 && "bg-basalt-muted/25",
			)}
			data-testid="thread-item"
		>
			{/* Desktop 4-column layout (H1) */}
			<div className="hidden sm:flex items-center">
				<div className="flex w-9 shrink-0 items-center justify-center pl-2.5">
					<ThreadRowIcon iconSrc={iconSrc} isGlobalAnnouncement={isGlobalAnnouncement} />
				</div>

				<div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5 px-2.5 py-2.5 leading-5">
					{badges.length > 0 && (
						<span className="inline-flex shrink-0 items-center gap-1">
							<ThreadBadgeList badges={badges} digestLevel={thread.digest} />
						</span>
					)}
					<Link
						href={threadHref}
						prefetch={false}
						className="forum-thread-title min-w-0 line-clamp-2 break-words text-sm font-medium leading-5 text-basalt-foreground transition-colors hover:text-basalt-primary"
						style={highlightStyle(hl)}
					>
						{thread.subject}
					</Link>
					{digestSrc && <DigestIcon level={thread.digest} />}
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
					<span className="shrink-0">
						<ThreadInlinePages
							threadId={thread.id}
							replies={thread.replies}
							postsPerPage={postsPerPage}
							returnTo={returnTo}
						/>
					</span>
				</div>

				<ThreadPersonCell
					userId={authorUserId}
					userName={authorName}
					avatarPath={authorAvatarPath}
					timestamp={thread.createdAt}
					className={THREAD_COL_AUTHOR}
					testId="thread-author-meta"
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
					testId="thread-last-post-meta"
				/>
			</div>

			{/* Mobile 2-row compact layout */}
			<div className="sm:hidden px-3 py-3 space-y-1.5">
				<div className="flex items-start gap-2">
					<ThreadRowIcon
						iconSrc={iconSrc}
						isGlobalAnnouncement={isGlobalAnnouncement}
						extraClass="mt-0.5 shrink-0"
					/>
					<div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5 leading-5">
						{badges.length > 0 && (
							<span className="inline-flex shrink-0 items-center gap-1">
								<ThreadBadgeList badges={badges} digestLevel={thread.digest} />
							</span>
						)}
						<Link
							href={threadHref}
							prefetch={false}
							className="forum-thread-title min-w-0 line-clamp-2 break-words text-sm font-medium leading-5 text-basalt-foreground transition-colors hover:text-basalt-primary"
							style={highlightStyle(hl)}
						>
							{thread.subject}
						</Link>
						{digestSrc && <DigestIcon level={thread.digest} />}
						<span className="shrink-0">
							<ThreadInlinePages
								threadId={thread.id}
								replies={thread.replies}
								postsPerPage={postsPerPage}
								returnTo={returnTo}
							/>
						</span>
					</div>
				</div>

				<div className="flex items-center justify-between gap-2 pl-7 text-xs leading-4 text-basalt-muted-foreground">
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
