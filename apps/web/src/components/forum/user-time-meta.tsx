"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { RelativeTime } from "./relative-time";
import { ForumAvatar } from "./user-avatar";
import { UserPopover } from "./user-popover";

interface UserTimeMetaProps {
	userId: number;
	userName: string;
	avatarPath: string;
	timestamp: number;
	/** "link" navigates to /users/:id; "popover" opens UserPopover on click. */
	interaction?: "link" | "popover";
	/** Elevate interactive trigger and time tooltip above stretched card links (after:inset-0). */
	elevated?: boolean;
	/** Optional leading icon/label (e.g. Reply icon for last-post metadata). */
	prefix?: ReactNode;
	/** Width cap for the avatar+username segment so long names truncate cleanly. */
	nameMaxWidthClass?: string;
	className?: string;
	testId?: string;
	nameTestId?: string;
	dateTestId?: string;
}

/**
 * Unified inline author/time metadata matching RecentShowcase:
 * [16px Avatar] [Username] [RelativeTime (exact datetime on hover)]
 */
export function UserTimeMeta({
	userId,
	userName,
	avatarPath,
	timestamp,
	interaction = "link",
	elevated = false,
	prefix,
	nameMaxWidthClass,
	className,
	testId,
	nameTestId,
	dateTestId,
}: UserTimeMetaProps) {
	const displayName = userName || "未知用户";
	const elevatedClass = elevated ? "relative z-10" : undefined;

	const avatar = (
		<ForumAvatar
			userId={userId > 0 ? userId : 0}
			userName={displayName}
			avatarPath={userId > 0 ? avatarPath : ""}
			size="sm"
			className="h-4 w-4 shrink-0"
		/>
	);

	let actor: ReactNode;
	if (userId <= 0) {
		actor = (
			<span
				className={cn("inline-flex min-w-0 items-center gap-1", nameMaxWidthClass)}
				data-testid={nameTestId}
			>
				{avatar}
				<span className="truncate">{displayName}</span>
			</span>
		);
	} else if (interaction === "popover") {
		actor = (
			<UserPopover
				userId={userId}
				triggerClassName={cn(
					"inline-flex min-w-0 items-center gap-1 transition-colors hover:text-basalt-primary",
					elevatedClass,
					nameMaxWidthClass,
				)}
			>
				{avatar}
				<span className="truncate" data-testid={nameTestId}>
					{displayName}
				</span>
			</UserPopover>
		);
	} else {
		actor = (
			<Link
				href={`/users/${userId}`}
				prefetch={false}
				className={cn(
					"inline-flex min-w-0 items-center gap-1 transition-colors hover:text-basalt-primary",
					elevatedClass,
					nameMaxWidthClass,
				)}
				data-testid={nameTestId}
			>
				{avatar}
				<span className="truncate">{displayName}</span>
			</Link>
		);
	}

	return (
		<span
			className={cn(
				"inline-flex min-w-0 items-center gap-1.5 text-xs leading-4 text-basalt-muted-foreground",
				className,
			)}
			data-testid={testId}
		>
			{prefix}
			{actor}
			<RelativeTime timestamp={timestamp} className={elevatedClass} testId={dateTestId} />
		</span>
	);
}
