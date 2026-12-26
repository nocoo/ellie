import type { ForumListRecommended } from "@ellie/types";
import { ThumbsUp } from "@nocoo/basalt/icons";
import Link from "next/link";

interface ForumRecommendedCardProps {
	threads: ForumListRecommended[];
}

export function ForumRecommendedCard({ threads }: ForumRecommendedCardProps) {
	if (threads.length === 0) return null;

	return (
		<div className="mt-3 rounded-basalt-xs border border-basalt-border bg-basalt-card/60 p-3">
			<div className="flex items-center gap-2 text-sm font-medium text-basalt-foreground">
				<ThumbsUp className="h-4 w-4 text-basalt-primary" />
				推荐主题
			</div>
			{/* Mobile: single column to avoid title truncation at 320/375. Desktop
			    keeps the original 2-column grid. */}
			<ul
				className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1"
				data-testid="forum-recommended-list"
			>
				{threads.map((t) => (
					<li
						key={t.id}
						className="flex items-baseline gap-2 text-sm text-basalt-foreground/90 leading-relaxed min-w-0"
					>
						<Link
							href={`/threads/${t.id}`}
							prefetch={false}
							className="truncate hover:underline hover:text-basalt-primary"
						>
							{t.subject}
						</Link>
						<span
							className="ml-auto shrink-0 text-xs text-basalt-muted-foreground hidden sm:inline"
							data-testid="forum-recommended-meta"
						>
							{t.authorName} · {t.replies} 回复
						</span>
					</li>
				))}
			</ul>
		</div>
	);
}
