"use client";

import { Banner } from "@nocoo/basalt/components/banner";
import { AlertCircle, CheckCircle2, Info } from "@nocoo/basalt/icons";

export type AdminInlineMessageVariant = "success" | "error" | "info";

export interface AdminInlineMessageProps {
	variant: AdminInlineMessageVariant;
	text: string;
	dense?: boolean;
	className?: string;
}

const VARIANT_ICONS: Record<AdminInlineMessageVariant, typeof CheckCircle2> = {
	success: CheckCircle2,
	error: AlertCircle,
	info: Info,
};

export function AdminInlineMessage({
	variant,
	text,
	dense = false,
	className,
}: AdminInlineMessageProps) {
	const Icon = VARIANT_ICONS[variant];
	return (
		<Banner
			role={variant === "error" ? "alert" : "status"}
			tone={variant === "error" ? "danger" : "neutral"}
			size={dense ? "sm" : "md"}
			icon={<Icon className="h-4 w-4" aria-hidden="true" />}
			description={text}
			className={className}
		/>
	);
}
