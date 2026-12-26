"use client";

import { Button, DialogClose, DialogContent } from "@nocoo/basalt";
import { X } from "@nocoo/basalt/icons";
import { type ComponentProps, useRef } from "react";

type AdminDialogContentProps = ComponentProps<typeof DialogContent> & {
	closeControl?: boolean;
	closeDisabled?: boolean;
};

export function AdminDialogContent({
	children,
	className,
	closeControl = true,
	closeDisabled = false,
	onOpenAutoFocus,
	onCloseAutoFocus,
	...props
}: AdminDialogContentProps) {
	const returnFocus = useRef<HTMLElement | null>(null);
	return (
		<DialogContent
			showCloseButton={false}
			{...props}
			className={className}
			onOpenAutoFocus={(event) => {
				const active =
					document.activeElement instanceof HTMLElement ? document.activeElement : null;
				const menuTrigger = active?.closest('[role="menu"]')?.getAttribute("aria-labelledby");
				returnFocus.current = menuTrigger ? document.getElementById(menuTrigger) : active;
				onOpenAutoFocus?.(event);
			}}
			onCloseAutoFocus={(event) => {
				onCloseAutoFocus?.(event);
				if (!event.defaultPrevented && returnFocus.current?.isConnected) {
					event.preventDefault();
					returnFocus.current.focus();
				}
			}}
		>
			{closeControl && (
				<DialogClose asChild>
					<Button
						variant="ghost"
						size="icon-sm"
						className="absolute right-4 top-4"
						aria-label="关闭弹窗"
						disabled={closeDisabled}
					>
						<X className="h-4 w-4" />
					</Button>
				</DialogClose>
			)}
			{children}
		</DialogContent>
	);
}
