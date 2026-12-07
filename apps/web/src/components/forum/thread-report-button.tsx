"use client";

// components/forum/thread-report-button.tsx — User-facing "举报主题" entry on thread header.
// Distinct from first-post (回帖) report; targets the thread itself.

import { Button } from "@nocoo/basalt/components/button";
import { Flag } from "@nocoo/basalt/icons";
import { useState } from "react";
import { ReportDialog } from "@/components/forum/report-dialog";
import { writeGatePreflight } from "@/viewmodels/forum/write-gate";

interface ThreadReportButtonProps {
	threadId: number;
	authorId: number;
	currentUserId: number | null;
}

export function ThreadReportButton({ threadId, authorId, currentUserId }: ThreadReportButtonProps) {
	const [open, setOpen] = useState(false);

	// UI hides self-report and anonymous entries; Worker remains the final guard.
	if (currentUserId === null || currentUserId === authorId) {
		return null;
	}

	return (
		<>
			<Button
				variant="outline"
				size="sm"
				className="h-8 gap-1.5 px-2.5 text-xs text-basalt-muted-foreground hover:border-basalt-destructive/40 hover:text-basalt-destructive"
				aria-label="举报主题"
				onClick={async () => {
					if (await writeGatePreflight(null, "report")) return;
					setOpen(true);
				}}
			>
				<Flag className="size-3.5" aria-hidden="true" />
				<span className="hidden sm:inline">举报主题</span>
			</Button>
			<ReportDialog open={open} onOpenChange={setOpen} targetType="thread" targetId={threadId} />
		</>
	);
}
