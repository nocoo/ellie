import { Inbox } from "@nocoo/basalt/icons";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface ForumEmptyStateProps {
	children: ReactNode;
	className?: string;
}

export function ForumEmptyState({ children, className }: ForumEmptyStateProps) {
	return (
		<div
			className={cn(
				"flex flex-col items-center gap-3 px-4 py-10 text-center text-sm text-basalt-muted-foreground",
				className,
			)}
		>
			<span
				className="flex h-11 w-11 items-center justify-center rounded-basalt-lg bg-basalt-muted"
				aria-hidden="true"
			>
				<Inbox className="h-5 w-5" />
			</span>
			{children}
		</div>
	);
}
