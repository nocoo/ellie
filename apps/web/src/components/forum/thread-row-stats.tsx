// components/forum/thread-row-stats.tsx — Shared inline stats for thread rows
// Matches HomeShowcaseItem stats rhythm (replies / views / optional recommends).

import { Eye, Heart, MessageSquare } from "@nocoo/basalt/icons";
import { formatCompactNumber } from "@/viewmodels/shared/formatting";

interface ThreadRowStatsProps {
	replies: number;
	views: number;
	recommends: number;
}

export function ThreadRowStats({ replies, views, recommends }: ThreadRowStatsProps) {
	return (
		<span
			data-testid="thread-row-stats"
			className="inline-flex shrink-0 items-center gap-3 whitespace-nowrap text-xs text-basalt-muted-foreground tabular-nums"
		>
			<span className="inline-flex items-center gap-1" title={`${replies} 条回复`}>
				<MessageSquare className="size-3" aria-hidden="true" />
				<span className="sr-only">回复 </span>
				{formatCompactNumber(replies)}
			</span>
			<span className="inline-flex items-center gap-1" title={`${views} 次查看`}>
				<Eye className="size-3" aria-hidden="true" />
				<span className="sr-only">浏览 </span>
				{formatCompactNumber(views)}
			</span>
			{recommends > 0 && (
				<span
					className="inline-flex items-center gap-1 text-basalt-destructive"
					title={`${recommends} 次推荐`}
				>
					<Heart className="size-3 fill-current" aria-hidden="true" />
					<span className="sr-only">推荐 </span>
					{formatCompactNumber(recommends)}
				</span>
			)}
		</span>
	);
}
