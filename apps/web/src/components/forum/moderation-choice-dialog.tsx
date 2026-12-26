"use client";

import { Button } from "@nocoo/basalt/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@nocoo/basalt/components/dialog";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

export interface ModerationChoiceOption<T> {
	value: T;
	label: string;
	description: string;
	icon: ReactNode;
}

interface ModerationChoiceDialogProps<T> {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	description: string;
	titleIcon: ReactNode;
	options: ModerationChoiceOption<T>[];
	defaultValue: T;
	onConfirm: (value: T) => void;
	loading?: boolean;
}

export function ModerationChoiceDialog<T>({
	open,
	onOpenChange,
	title,
	description,
	titleIcon,
	options,
	defaultValue,
	onConfirm,
	loading,
}: ModerationChoiceDialogProps<T>) {
	const [selected, setSelected] = useState<T>(defaultValue);
	useEffect(() => {
		if (open) setSelected(defaultValue);
	}, [open, defaultValue]);

	const handleConfirm = () => {
		if (!loading) onConfirm(selected);
	};

	return (
		<Dialog open={open} onOpenChange={(next) => !loading && onOpenChange(next)}>
			<DialogContent className="flex flex-col overflow-hidden sm:max-w-lg">
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2">
						{titleIcon}
						{title}
					</DialogTitle>
					<DialogDescription>{description}</DialogDescription>
				</DialogHeader>

				<div className="min-h-0 overflow-y-auto overscroll-contain space-y-2 py-2">
					{options.map((option, idx) => (
						<Button
							// biome-ignore lint/suspicious/noArrayIndexKey: static options array
							key={idx}
							type="button"
							variant="outline"
							size="tile"
							disabled={loading}
							aria-pressed={selected === option.value}
							className="h-auto w-full flex-row items-center justify-start gap-3 text-left font-normal"
							onClick={() => setSelected(option.value)}
						>
							{option.icon}
							<div className="min-w-0 flex-1">
								<div className="font-medium">{option.label}</div>
								<div className="text-sm text-basalt-muted-foreground">{option.description}</div>
							</div>
						</Button>
					))}
				</div>

				<DialogFooter>
					<Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
						取消
					</Button>
					<Button onClick={handleConfirm} disabled={loading}>
						{loading ? "处理中..." : "确定"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
