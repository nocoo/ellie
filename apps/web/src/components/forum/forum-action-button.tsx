import { Loader2, type LucideIcon } from "@nocoo/basalt/icons";

interface ForumActionButtonProps {
	icon: LucideIcon;
	label: string;
	onClick?: () => void;
	disabled?: boolean;
	busy?: boolean;
	variant?: "default" | "destructive";
}

export function ForumActionButton({
	icon: Icon,
	label,
	onClick,
	disabled,
	busy = false,
	variant = "default",
}: ForumActionButtonProps) {
	return (
		<button
			type="button"
			onClick={onClick}
			disabled={disabled || busy}
			aria-busy={busy || undefined}
			className={`basalt-focus inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
				variant === "destructive"
					? "text-basalt-destructive/70 hover:text-basalt-destructive"
					: "text-basalt-muted-foreground hover:bg-basalt-accent hover:text-basalt-foreground"
			}`}
		>
			{busy ? (
				<Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
			) : (
				<Icon className="h-3.5 w-3.5" aria-hidden="true" />
			)}
			<span>{label}</span>
		</button>
	);
}
