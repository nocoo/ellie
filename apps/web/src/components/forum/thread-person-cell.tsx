"use client";

// components/forum/thread-person-cell.tsx — Desktop 2-row left-aligned person cell (H1)
// Row 1: [16px Avatar] [Username]
// Row 2: [RelativeTime (exact datetime on hover)], indented 22px under username

import { cn } from "@/lib/utils";
import { RelativeTime } from "./relative-time";
import { ForumAvatar } from "./user-avatar";
import { UserPopover } from "./user-popover";

export const THREAD_COL_AUTHOR = "w-[144px]";
export const THREAD_COL_STATS = "w-[88px]";
export const THREAD_COL_LAST_POST = "w-[152px]";

interface ThreadPersonCellProps {
	userId: number;
	userName: string;
	avatarPath: string;
	timestamp: number;
	/** Shown when there is no activity (e.g. 0-reply last-post column). */
	emptyText?: string;
	className?: string;
	testId?: string;
}

export function ThreadPersonCell({
	userId,
	userName,
	avatarPath,
	timestamp,
	emptyText,
	className,
	testId,
}: ThreadPersonCellProps) {
	if (timestamp <= 0) {
		return (
			<div
				className={cn("shrink-0 px-2 py-2 text-xs text-basalt-muted-foreground/50", className)}
				data-testid={testId}
			>
				{emptyText ?? "—"}
			</div>
		);
	}

	const displayName = userName || "未知用户";
	const avatar = (
		<ForumAvatar
			userId={userId > 0 ? userId : 0}
			userName={displayName}
			avatarPath={userId > 0 ? avatarPath : ""}
			size="sm"
			className="h-4 w-4 shrink-0"
		/>
	);

	return (
		<div
			className={cn("flex min-w-0 shrink-0 flex-col gap-0.5 px-2 py-2", className)}
			data-testid={testId}
		>
			{userId > 0 ? (
				<UserPopover
					userId={userId}
					triggerClassName="inline-flex min-w-0 max-w-full items-center gap-1.5 text-left text-xs font-medium leading-4 text-basalt-foreground transition-colors hover:text-basalt-primary"
				>
					{avatar}
					<span className="truncate">{displayName}</span>
				</UserPopover>
			) : (
				<span className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-xs font-medium leading-4 text-basalt-muted-foreground">
					{avatar}
					<span className="truncate">{displayName}</span>
				</span>
			)}
			<RelativeTime
				timestamp={timestamp}
				className="block truncate pl-[22px] text-[11px] leading-4 text-basalt-muted-foreground"
			/>
		</div>
	);
}
