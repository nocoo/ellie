// components/forum/thread-row-stats.tsx — Shared stats display for thread rows
// "column": desktop 2-row right-aligned replies/views cell (H1)
// "inline": mobile compact single-row replies/views/recommends strip

import { Eye, Heart, MessageSquare } from "@nocoo/basalt/icons";
import { cn } from "@/lib/utils";
import { formatCompactNumber, formatNumber } from "@/viewmodels/shared/formatting";
import { THREAD_COL_STATS } from "./thread-person-cell";

const HOT_REPLY_THRESHOLD = 50;

interface ThreadRowStatsProps {
	replies: number;
	views: number;
	recommends: number;
	variant?: "column" | "inline";
}

export function ThreadRowStats({
	replies,
	views,
	recommends,
	variant = "inline",
}: ThreadRowStatsProps) {
	if (variant === "column") {
		const isHot = replies >= HOT_REPLY_THRESHOLD;
		return (
			<div
				data-testid="thread-row-stats-desktop"
				className={cn(
					"flex shrink-0 flex-col items-end justify-center gap-0.5 py-2 pl-1 pr-3 tabular-nums",
					THREAD_COL_STATS,
				)}
			>
				<span
					className={cn(
						"inline-flex items-center gap-1 text-xs leading-4",
						isHot ? "font-semibold text-basalt-primary" : "font-medium text-basalt-foreground",
					)}
					title={`${formatNumber(replies)} 条回复`}
				>
					<MessageSquare className="size-3 shrink-0 opacity-65" aria-hidden="true" />
					<span className="sr-only">回复 </span>
					{formatCompactNumber(replies)}
				</span>
				<span
					className="inline-flex items-center gap-1 text-[11px] leading-4 text-basalt-muted-foreground/80"
					title={`${formatNumber(views)} 次查看`}
				>
					<Eye className="size-3 shrink-0 opacity-65" aria-hidden="true" />
					<span className="sr-only">浏览 </span>
					{formatCompactNumber(views)}
				</span>
			</div>
		);
	}

	return (
		<span
			data-testid="thread-row-stats"
			className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap text-xs text-basalt-muted-foreground tabular-nums"
		>
			<span className="inline-flex items-center gap-1" title={`${formatNumber(replies)} 条回复`}>
				<MessageSquare className="size-3" aria-hidden="true" />
				<span className="sr-only">回复 </span>
				{formatCompactNumber(replies)}
			</span>
			<span className="inline-flex items-center gap-1" title={`${formatNumber(views)} 次查看`}>
				<Eye className="size-3" aria-hidden="true" />
				<span className="sr-only">浏览 </span>
				{formatCompactNumber(views)}
			</span>
			{recommends > 0 && (
				<span
					className="inline-flex items-center gap-0.5 text-basalt-destructive"
					title={`${formatNumber(recommends)} 次推荐`}
				>
					<Heart className="size-3 fill-current" aria-hidden="true" />
					<span className="sr-only">推荐 </span>
					{formatCompactNumber(recommends)}
				</span>
			)}
		</span>
	);
}
