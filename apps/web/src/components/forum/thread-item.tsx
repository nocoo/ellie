"use client";

// components/forum/thread-item.tsx — Two-row unified thread row aligned with RecentShowcase
// Row 1: Icon + badges + subject + digest/pages | desktop inline stats
// Row 2: [16px Avatar · Author · RelativeTime]  | desktop last reply meta / mobile stats

import { Reply } from "@nocoo/basalt/icons";
import Link from "next/link";
import { DigestIcon } from "@/components/forum/digest-icon";
import { highlightStyle, type ThreadDisplayItem } from "@/viewmodels/forum/thread-list";
import { ThreadBadgeList } from "./thread-badge";
import { ThreadInlinePages } from "./thread-inline-pages";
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

	const showLastReply =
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
			className="flex items-start gap-2.5 border-b border-basalt-border/50 px-4 py-3 last:border-0 transition-colors hover:bg-basalt-accent/50 focus-within:ring-2 focus-within:ring-basalt-primary/50 focus-within:ring-inset"
			data-testid="thread-item"
		>
			<div className="mt-0.5 shrink-0">
				<ThreadRowIcon iconSrc={iconSrc} isGlobalAnnouncement={isGlobalAnnouncement} />
			</div>

			<div className="min-w-0 flex-1 space-y-1.5">
				<div className="flex items-start gap-3">
					<div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5 leading-5">
						{badges.length > 0 && (
							<span className="inline-flex items-center gap-1 shrink-0">
								<ThreadBadgeList badges={badges} digestLevel={thread.digest} />
							</span>
						)}
						<Link
							href={threadHref}
							prefetch={false}
							className="forum-thread-title min-w-0 line-clamp-2 break-words text-sm font-medium leading-5 text-basalt-foreground hover:text-basalt-primary transition-colors"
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

					<div className="hidden sm:flex shrink-0 items-center pt-0.5">
						<ThreadRowStats
							replies={thread.replies}
							views={thread.views}
							recommends={thread.recommends}
						/>
					</div>
				</div>

				<div className="flex items-center justify-between gap-3 text-xs leading-4 text-basalt-muted-foreground">
					<UserTimeMeta
						userId={authorUserId}
						userName={authorName}
						avatarPath={authorAvatarPath}
						timestamp={thread.createdAt}
						interaction="popover"
						nameMaxWidthClass="max-w-36 sm:max-w-44"
						testId="thread-author-meta"
					/>

					{showLastReply && (
						<UserTimeMeta
							userId={lastPosterUserId}
							userName={lastPosterName}
							avatarPath={lastPosterAvatarPath}
							timestamp={thread.lastPostAt}
							interaction="popover"
							prefix={<Reply className="size-3 shrink-0 opacity-60" aria-hidden="true" />}
							nameMaxWidthClass="max-w-36"
							className="hidden sm:inline-flex shrink-0"
							testId="thread-last-post-meta"
						/>
					)}

					<span className="sm:hidden shrink-0">
						<ThreadRowStats
							replies={thread.replies}
							views={thread.views}
							recommends={thread.recommends}
						/>
					</span>
				</div>
			</div>
		</div>
	);
}
