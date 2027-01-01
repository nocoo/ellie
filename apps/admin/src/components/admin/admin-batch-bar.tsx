"use client";

import { Button, LayerCard, Separator } from "@nocoo/basalt";
import { X } from "@nocoo/basalt/icons";

export interface BatchAction {
	key: string;
	label: string;
	variant?: "default" | "destructive" | "outline";
}

export interface AdminBatchBarProps {
	selectedCount: number;
	disabled?: boolean;
	actions: BatchAction[];
	onAction: (key: string) => void;
	onClear: () => void;
}

export function AdminBatchBar({
	selectedCount,
	disabled = false,
	actions,
	onAction,
	onClear,
}: AdminBatchBarProps) {
	if (selectedCount === 0) return null;

	return (
		<section
			className="fixed bottom-[calc(var(--basalt-space-6)+var(--basalt-safe-bottom))] left-1/2 z-50 w-max max-w-[calc(100vw-2rem-var(--basalt-safe-left)-var(--basalt-safe-right))] -translate-x-1/2"
			aria-label="批量操作"
		>
			<LayerCard
				padding="sm"
				className="flex flex-wrap items-center justify-center gap-3 [&>*]:shrink-0"
			>
				<span className="text-sm font-medium text-basalt-foreground">{selectedCount} 已选</span>
				<Separator orientation="vertical" className="h-4" />
				{actions.map((action) => (
					<Button
						key={action.key}
						variant={action.variant ?? "default"}
						size="sm"
						disabled={disabled}
						onClick={() => onAction(action.key)}
					>
						{action.label}
					</Button>
				))}
				<Button
					type="button"
					disabled={disabled}
					onClick={onClear}
					className="ml-1"
					aria-label="清除选择"
					variant="ghost"
					size="icon-sm"
				>
					<X className="h-4 w-4" />
				</Button>
			</LayerCard>
		</section>
	);
}
