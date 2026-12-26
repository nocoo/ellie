import { Button } from "@nocoo/basalt/components/button";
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
		<Button
			type="button"
			variant="ghost"
			size="sm"
			onClick={onClick}
			disabled={disabled || busy}
			aria-busy={busy || undefined}
			className={
				variant === "destructive"
					? "text-basalt-danger/80 hover:text-basalt-danger"
					: "text-basalt-muted-foreground hover:text-basalt-foreground"
			}
		>
			{busy ? (
				<Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
			) : (
				<Icon className="h-3.5 w-3.5" aria-hidden="true" />
			)}
			<span>{label}</span>
		</Button>
	);
}
