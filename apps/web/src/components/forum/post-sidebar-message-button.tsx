// post-sidebar-message-button.tsx — "发站内信" button with write-gate preflight
// Opens ComposeMessageDialog in-place instead of navigating away,
// so the user stays on the current thread page.

"use client";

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
			<button
				type="button"
				onClick={async () => {
					if (await writeGatePreflight(null, "message")) return;
					setOpen(true);
				}}
				className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-basalt-border/70 bg-basalt-card/80 px-2.5 py-1.5 text-xs font-medium text-basalt-muted-foreground transition-colors hover:border-basalt-primary/40 hover:text-basalt-primary"
			>
				<Mail className="size-3.5 shrink-0" aria-hidden="true" />
				发站内信
			</button>
			<ComposeMessageDialog
				open={open}
				onOpenChange={setOpen}
				initialRecipient={{ id: userId, username }}
			/>
		</>
	);
}
