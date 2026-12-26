"use client";

import { Button } from "@nocoo/basalt/components/button";
import { Mail } from "@nocoo/basalt/icons";
import { useState } from "react";
import { ComposeMessageDialog } from "@/components/forum/compose-message-dialog";
import { writeGatePreflight } from "@/viewmodels/forum/write-gate";

interface PostSidebarMessageButtonProps {
	userId: number;
	username: string;
}

export function PostSidebarMessageButton({ userId, username }: PostSidebarMessageButtonProps) {
	const [open, setOpen] = useState(false);

	return (
		<>
			<Button
				type="button"
				variant="outline"
				size="sm"
				onClick={async () => {
					if (await writeGatePreflight(null, "message")) return;
					setOpen(true);
				}}
				className="w-full text-basalt-muted-foreground hover:text-basalt-primary"
			>
				<Mail className="size-3.5 shrink-0" aria-hidden="true" />
				发站内信
			</Button>
			<ComposeMessageDialog
				open={open}
				onOpenChange={setOpen}
				initialRecipient={{ id: userId, username }}
			/>
		</>
	);
}
