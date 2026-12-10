"use client";

import { Button } from "@nocoo/basalt/components/button";
import { Dialog, DialogContent } from "@nocoo/basalt/components/dialog";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function EditorDialogFrame({
	open,
	onOpenChange,
	children,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	children: ReactNode;
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				className={cn(
					"sm:w-[min(90vw,var(--dialog-max-width))] sm:max-w-4xl",
					"h-[90dvh] max-h-[min(90dvh,var(--dialog-max-height))] overflow-hidden flex flex-col gap-0",
					"rounded-2xl p-0",
				)}
			>
				{children}
			</DialogContent>
		</Dialog>
	);
}

interface EditorDialogShellProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	header: ReactNode;
	children: ReactNode;
	onSubmit: () => void;
	canSubmit: boolean;
	submitting: boolean;
	busy?: boolean;
	onCancel: () => void;
	footerHint: string;
	submitLabel: string;
	submittingLabel: string;
	submitIcon: ReactNode;
}

export function EditorDialogShell({
	open,
	onOpenChange,
	header,
	children,
	onSubmit,
	canSubmit,
	submitting,
	busy = submitting,
	onCancel,
	footerHint,
	submitLabel,
	submittingLabel,
	submitIcon,
}: EditorDialogShellProps) {
	return (
		<EditorDialogFrame
			open={open}
			onOpenChange={(next) => {
				if (!busy) onOpenChange(next);
			}}
		>
			<div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
				<div className="shrink-0">{header}</div>

				<div className="flex min-h-96 flex-1 flex-col px-5 py-4">{children}</div>
			</div>

			<div className="shrink-0 border-t border-basalt-border bg-basalt-muted/20 px-5 py-3">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<p className="hidden text-xs text-basalt-muted-foreground sm:block">{footerHint}</p>
					<div className="ml-auto flex items-center justify-end gap-2">
						<Button variant="ghost" onClick={onCancel} disabled={busy}>
							取消
						</Button>
						<Button
							onClick={onSubmit}
							disabled={!canSubmit || busy}
							className="gap-2"
							aria-busy={submitting}
						>
							{submitIcon}
							{submitting ? submittingLabel : submitLabel}
						</Button>
					</div>
				</div>
			</div>
		</EditorDialogFrame>
	);
}
