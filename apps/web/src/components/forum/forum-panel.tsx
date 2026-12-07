import type { ForumTreeNode } from "@ellie/types";
import { GRID_THRESHOLD, needsGridTailSpacer } from "@/viewmodels/forum/forum-list";
import { ForumCard } from "./forum-card";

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
			<div className="divide-y divide-basalt-border/70">
				{forums.map((forum) => (
					<ForumCard key={forum.id} forum={forum} layout="wide" />
				))}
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
					className="hidden min-h-[66px] bg-basalt-card sm:block"
					aria-hidden="true"
					data-testid="forum-grid-spacer"
				/>
			)}
		</div>
	);
}
