"use client";

import { Button } from "@nocoo/basalt/components/button";
import { Flag } from "@nocoo/basalt/icons";
import { useState } from "react";
import { ReportDialog } from "@/components/forum/report-dialog";
import { writeGatePreflight } from "@/viewmodels/forum/write-gate";

interface UserReportButtonProps {
	userId: number;
	isOwnProfile: boolean;
	isLoggedIn: boolean;
}

export function UserReportButton({ userId, isOwnProfile, isLoggedIn }: UserReportButtonProps) {
	const [open, setOpen] = useState(false);

	if (!isLoggedIn || isOwnProfile) {
		return null;
	}

	return (
		<>
			<Button
				variant="outline"
				size="sm"
				className="gap-1.5"
				aria-label="举报用户"
				onClick={async () => {
					if (await writeGatePreflight(null, "report")) return;
					setOpen(true);
				}}
			>
				<Flag className="h-3.5 w-3.5" />
				<span className="hidden sm:inline">举报用户</span>
			</Button>
			<ReportDialog open={open} onOpenChange={setOpen} targetType="user" targetId={userId} />
		</>
	);
}
