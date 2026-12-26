// components/forum/thread-list-header.tsx — Subtle 11px desktop column header
// Shares exact fixed column widths with ThreadItem and DigestCard (H1).

import { cn } from "@/lib/utils";
import { THREAD_COL_AUTHOR, THREAD_COL_LAST_POST, THREAD_COL_STATS } from "./thread-person-cell";

export function ThreadListHeader() {
	return (
		<div
			className="hidden sm:flex items-center border-b border-basalt-border/60 bg-basalt-card text-basalt-xs font-medium leading-4 text-basalt-muted-foreground/75"
			data-testid="thread-list-header"
		>
			<div className="min-w-0 flex-1 py-2 pl-4 pr-3">主题</div>
			<div className={cn("shrink-0 px-2 py-2", THREAD_COL_AUTHOR)}>作者</div>
			<div className={cn("shrink-0 py-2 pl-1 pr-3 text-right", THREAD_COL_STATS)}>回复/查看</div>
			<div className={cn("shrink-0 py-2 pl-2 pr-4", THREAD_COL_LAST_POST)}>最后发表</div>
		</div>
	);
}
