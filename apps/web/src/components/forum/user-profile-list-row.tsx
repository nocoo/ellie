import { formatCompactNumber } from "@ellie/shared";
import type { ThreadBadgeSource } from "@ellie/types";
import { decodeHighlight, getThreadBadges } from "@ellie/types";
import Link from "next/link";
import { DigestIcon } from "@/components/forum/digest-icon";
import { ThreadBadgeList } from "@/components/forum/thread-badge";
import { ThreadRowIcon } from "@/components/forum/thread-row-icon";
import {
	filterIconRedundantBadges,
	getDigestIconSrc,
	getThreadIconSrc,
	highlightStyle,
} from "@/viewmodels/forum/thread-list";
import { RelativeTime } from "./relative-time";

export const PROFILE_ROW_GRID_COLS = "28px minmax(0,1fr) 6rem 6rem 5.5rem";

export interface ProfileRowThreadSource extends ThreadBadgeSource {
	id: number;
	forumId: number;
	subject: string;
	replies: number;
	views: number;
	createdAt: number;
	lastPostAt: number;
	highlight: number;
}

interface UserProfileListRowProps {
	thread: ProfileRowThreadSource;
	forumsById: Readonly<Record<number, string>>;
	timeSource?: "created" | "lastPost";
	displayTime?: number;
}

export function UserProfileListRow({
	thread,
	forumsById,
	timeSource = "created",
	displayTime,
}: UserProfileListRowProps) {
	const badges = filterIconRedundantBadges(getThreadBadges(thread));
	const hl = decodeHighlight(thread.highlight);
	const iconSrc = getThreadIconSrc(thread);
	const digestSrc = getDigestIconSrc(thread.digest);
	const time =
		displayTime ??
		(timeSource === "lastPost" ? (thread.lastPostAt ?? thread.createdAt) : thread.createdAt);
	const forumName = forumsById[thread.forumId];

	const titleLink = (
		<Link
			href={`/threads/${thread.id}`}
			prefetch={false}
			className="forum-thread-title min-w-0 line-clamp-2 break-words text-sm font-medium text-basalt-foreground hover:text-basalt-primary transition-colors"
			style={highlightStyle(hl)}
		>
			{thread.subject}
		</Link>
	);

	const forumChip = forumName ? (
		<Link
			href={`/forums/${thread.forumId}`}
			prefetch={false}
			className="block max-w-full truncate text-xs text-basalt-muted-foreground hover:text-basalt-primary transition-colors"
		>
			{forumName}
		</Link>
	) : null;

	const statsText = `${formatCompactNumber(thread.replies)}回 · ${formatCompactNumber(thread.views)}览`;

	return (
		<div
			className="border-b border-basalt-border/50 last:border-0 transition-colors hover:bg-basalt-accent/50"
			data-testid="user-profile-list-row"
		>
			<div
				className="hidden sm:grid items-center gap-2 px-3 py-3"
				style={{ gridTemplateColumns: PROFILE_ROW_GRID_COLS }}
			>
				<div className="flex justify-center" data-testid="row-col-icon">
					<ThreadRowIcon iconSrc={iconSrc} isGlobalAnnouncement={thread.sticky === 2} />
				</div>
				<div className="min-w-0 flex items-center gap-1.5" data-testid="row-col-title">
					{badges.length > 0 && (
						<span className="inline-flex items-center gap-1 shrink-0">
							<ThreadBadgeList badges={badges} digestLevel={thread.digest} />
						</span>
					)}
					{titleLink}
					{digestSrc && <DigestIcon level={thread.digest} />}
				</div>
				<div className="min-w-0 text-xs" data-testid="row-col-forum">
					{forumChip ?? <span className="text-basalt-muted-foreground/60">—</span>}
				</div>
				<div
					className="tabular-nums text-xs text-basalt-muted-foreground text-right"
					data-testid="row-col-stats"
				>
					{statsText}
				</div>
				<div
					className="tabular-nums text-xs text-basalt-muted-foreground text-right"
					data-testid="row-col-time"
				>
					<RelativeTime timestamp={time} />
				</div>
			</div>

			<div className="sm:hidden px-3 py-3">
				<div className="flex items-start gap-1.5">
					<ThreadRowIcon
						iconSrc={iconSrc}
						isGlobalAnnouncement={thread.sticky === 2}
						extraClass="mt-0.5"
					/>
					<div className="min-w-0 flex-1">
						{badges.length > 0 && (
							<div className="flex items-center gap-1.5">
								<ThreadBadgeList badges={badges} digestLevel={thread.digest} />
							</div>
						)}
						<div className="flex items-center gap-1.5">
							{titleLink}
							{digestSrc && <DigestIcon level={thread.digest} />}
						</div>
					</div>
					<RelativeTime timestamp={time} className="text-xs text-basalt-muted-foreground" />
				</div>
				<div className="mt-2 ml-6 flex flex-wrap items-center gap-1.5 text-xs text-basalt-muted-foreground">
					{forumChip}
					{forumChip && <span className="shrink-0">·</span>}
					<span className="tabular-nums shrink-0">{statsText}</span>
				</div>
			</div>
		</div>
	);
}

/**
 * Desktop-only column header for the profile-list, reusing the same grid
 * template so the labels line up over the data columns. Hidden on mobile —
 * the mobile layout is two-row compact and doesn't benefit from a header.
 *
 * Rendered once per tab, above the list of rows. Three tabs share this
 * header so column widths never drift independently.
 */
export function UserProfileListHeader() {
	return (
		<div
			className="hidden sm:grid items-center gap-2 px-3 py-3 border-b border-basalt-border text-xs text-basalt-muted-foreground bg-basalt-muted/30"
			style={{ gridTemplateColumns: PROFILE_ROW_GRID_COLS }}
			data-testid="user-profile-list-header"
		>
			<div />
			<div>主题</div>
			<div>板块</div>
			<div className="text-right">回复 · 查看</div>
			<div className="text-right">时间</div>
		</div>
	);
}
