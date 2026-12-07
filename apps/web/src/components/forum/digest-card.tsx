// components/forum/digest-card.tsx — Two-row unified digest thread card aligned with RecentShowcase
// Row 1: Badges + highlight-styled subject | desktop inline stats
// Row 2: [16px Avatar · Author · RelativeTime] | desktop last reply meta / mobile stats

import type { Thread, ThreadBadge } from "@ellie/types";
import { decodeHighlight } from "@ellie/types";
import { Reply } from "@nocoo/basalt/icons";
import Link from "next/link";
import type { CSSProperties } from "react";
import { ThreadBadgeList } from "@/components/forum/thread-badge";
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
			className={`border-l-2 ${borderClass} border-b border-basalt-border/50 px-4 py-3 last:border-b-0 transition-colors hover:bg-basalt-accent/50`}
			data-testid="digest-card"
		>
			<div className="min-w-0 space-y-1.5">
				<div className="flex items-start gap-3">
					<div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5 leading-5">
						{badges.length > 0 && (
							<span className="inline-flex items-center gap-1 shrink-0">
								<ThreadBadgeList badges={badges} digestLevel={thread.digest} />
							</span>
						)}
						<Link
							href={`/threads/${thread.id}`}
							prefetch={false}
							className="forum-thread-title min-w-0 line-clamp-2 break-words text-sm font-medium leading-5 text-basalt-foreground hover:text-basalt-primary transition-colors"
							style={titleStyle}
						>
							{thread.subject}
						</Link>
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
						testId="digest-author-meta"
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
							testId="digest-last-post-meta"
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
