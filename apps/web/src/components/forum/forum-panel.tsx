import type { ForumTreeNode } from "@ellie/types";
import { GRID_THRESHOLD, needsGridTailSpacer } from "@/viewmodels/forum/forum-list";
import { FORUM_WIDE_GRID_COLS, ForumCard } from "./forum-card";

export function ForumPanel({
	forums,
	layout = "auto",
}: {
	forums: ForumTreeNode[];
	layout?: "auto" | "wide" | "grid";
}) {
	const grid = layout === "grid" || (layout === "auto" && forums.length > GRID_THRESHOLD);
	if (!grid) {
		return (
			<div>
				{forums.length > 0 && (
					<div
						className={`hidden items-center gap-x-4 border-b border-basalt-border/70 bg-basalt-muted/25 px-4 py-1.5 text-2xs font-medium text-basalt-muted-foreground sm:grid ${FORUM_WIDE_GRID_COLS}`}
						aria-hidden="true"
						data-testid="forum-wide-header"
					>
						<span />
						<span>版块与简介</span>
						<span className="text-right">主题</span>
						<span className="text-right">帖子</span>
						<span className="hidden lg:block">最新发表</span>
					</div>
				)}
				<div className="divide-y divide-basalt-border/70">
					{forums.map((forum) => (
						<ForumCard key={forum.id} forum={forum} layout="wide" />
					))}
				</div>
			</div>
		);
	}

	return (
		<div className="grid grid-cols-1 gap-px bg-basalt-border/70 sm:grid-cols-2">
			{forums.map((forum) => (
				<div key={forum.id} className="min-w-0 bg-basalt-card">
					<ForumCard forum={forum} layout="grid" />
				</div>
			))}
			{needsGridTailSpacer(forums.length) && (
				<div
					className="hidden min-h-[66px] items-center justify-center bg-basalt-muted/25 px-4 text-xs text-basalt-muted-foreground sm:flex"
					aria-hidden="true"
					data-testid="forum-grid-spacer"
				>
					共 {forums.length} 个版块
				</div>
			)}
		</div>
	);
}
