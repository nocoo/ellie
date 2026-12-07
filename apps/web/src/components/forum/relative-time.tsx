"use client";

import { cn } from "@/lib/utils";
import { formatExactDateTime, formatRelativeTime } from "@/viewmodels/shared/formatting";

interface RelativeTimeProps {
	timestamp: number;
	className?: string;
	fallback?: string;
	testId?: string;
}

export function RelativeTime({ timestamp, className, fallback = "", testId }: RelativeTimeProps) {
	if (!Number.isFinite(timestamp) || timestamp <= 0) {
		return fallback ? (
			<span
				className={cn("shrink-0 whitespace-nowrap tabular-nums", className)}
				data-testid={testId}
			>
				{fallback}
			</span>
		) : null;
	}

	const exact = formatExactDateTime(timestamp);
	const relative = formatRelativeTime(timestamp);

	return (
		<time
			dateTime={new Date(timestamp * 1000).toISOString()}
			title={exact}
			suppressHydrationWarning
			className={cn("shrink-0 whitespace-nowrap tabular-nums", className)}
			data-testid={testId}
		>
			{relative}
		</time>
	);
}
