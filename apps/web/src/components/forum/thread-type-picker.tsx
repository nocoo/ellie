"use client";

import type { ForumThreadType } from "@ellie/types";
import { Button } from "@nocoo/basalt/components/button";
import { cn } from "@/lib/utils";

interface ThreadTypePickerProps {
	types: ForumThreadType[];
	value: number | null;
	onChange: (typeId: number | null) => void;
	required?: boolean;
	error?: string | null;
	disabled?: boolean;
}

export function ThreadTypePicker({
	types,
	value,
	onChange,
	required = false,
	error,
	disabled = false,
}: ThreadTypePickerProps) {
	if (types.length === 0) return null;

	return (
		// biome-ignore lint/a11y/useSemanticElements: not a form control; <fieldset>/<legend> would introduce form/reset semantics we don't want. Pills already expose aria-checked for the single-select state.
		<div className="px-5 pt-3" data-testid="thread-type-picker" role="group" aria-label="主题分类">
			<div className="flex flex-wrap items-center gap-2">
				<span className="text-xs text-basalt-muted-foreground">
					分类
					{required && <span className="ml-0.5 text-basalt-destructive">*</span>}：
				</span>
				{!required && (
					<TypePill
						label="不选"
						active={value == null}
						disabled={disabled}
						onClick={() => onChange(null)}
					/>
				)}
				{types.map((t) => (
					<TypePill
						key={t.id}
						label={t.name}
						active={value === t.id}
						disabled={disabled}
						onClick={() => onChange(t.id)}
					/>
				))}
			</div>
			{error && (
				<p className="mt-1.5 text-xs text-basalt-destructive" role="alert">
					{error}
				</p>
			)}
		</div>
	);
}

interface TypePillProps {
	label: string;
	active: boolean;
	disabled: boolean;
	onClick: () => void;
}

function TypePill({ label, active, disabled, onClick }: TypePillProps) {
	return (
		<Button
			type="button"
			variant={active ? "default" : "outline"}
			size="sm"
			aria-pressed={active}
			aria-checked={active}
			disabled={disabled}
			onClick={onClick}
			className={cn(
				"h-7 px-3 text-xs",
				active && "bg-basalt-primary text-basalt-primary-foreground hover:bg-basalt-primary/90",
			)}
		>
			{label}
		</Button>
	);
}
