"use client";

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

	if (currentUserId === null || currentUserId === authorId) {
		return null;
	}

	return (
		<>
			<Button
				variant="outline"
				size="sm"
				className="text-basalt-muted-foreground hover:text-basalt-danger"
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
