"use client";

import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const CAP_SHADOW_SKIN = `
.credits {
	left: -9999px !important;
	width: 0 !important;
	height: 0 !important;
	overflow: hidden !important;
	margin: 0 !important;
	padding: 0 !important;
}
.captcha {
	box-sizing: border-box;
	overflow: hidden;
}
.captcha:hover {
	filter: none;
}
.captcha p {
	font-size: 0.875rem;
	font-weight: 500;
}
`;

interface CapWidgetElement extends HTMLElement {
	solve?: () => Promise<unknown>;
}

interface CapWidgetProps {
	apiEndpoint: string;
	onSolve?: (token: string) => void;
	onError?: (message: string) => void;
	className?: string;
	/** Defer importing and mounting `@cap.js/widget` until activated (prevents cold-load challenge prefetch). */
	active?: boolean;
	onActivate?: () => void;
}

export function CapWidget({
	apiEndpoint,
	onSolve,
	onError,
	className,
	active = true,
	onActivate,
}: CapWidgetProps) {
	const widgetRef = useRef<CapWidgetElement>(null);
	const [selfActive, setSelfActive] = useState(false);
	const [mounted, setMounted] = useState(false);
	const autoSolveRef = useRef(false);

	const isActive = active || selfActive;

	const onSolveRef = useRef(onSolve);
	const onErrorRef = useRef(onError);
	useEffect(() => {
		onSolveRef.current = onSolve;
	}, [onSolve]);
	useEffect(() => {
		onErrorRef.current = onError;
	}, [onError]);

	useEffect(() => {
		if (!isActive || mounted) return;
		let cancelled = false;
		import("@cap.js/widget").then(() => {
			if (!cancelled) setMounted(true);
		});
		return () => {
			cancelled = true;
		};
	}, [isActive, mounted]);

	useEffect(() => {
		if (!mounted) return;
		const widget = widgetRef.current;
		if (!widget) return;

		const handleSolve = (e: Event) => {
			const detail = (e as CustomEvent<{ token: string }>).detail;
			onSolveRef.current?.(detail.token);
		};

		const handleError = (e: Event) => {
			const detail = (e as CustomEvent<{ message: string }>).detail;
			onErrorRef.current?.(detail.message);
		};

		widget.addEventListener("solve", handleSolve);
		widget.addEventListener("error", handleError);

		const applySkin = () => {
			const root = widget.shadowRoot;
			if (!root || root.querySelector("[data-ellie-cap-skin]")) return;
			const style = document.createElement("style");
			style.setAttribute("data-ellie-cap-skin", "");
			style.textContent = CAP_SHADOW_SKIN;
			root.appendChild(style);
		};
		applySkin();
		const frame = requestAnimationFrame(() => {
			applySkin();
			if (autoSolveRef.current) {
				autoSolveRef.current = false;
				void widget.solve?.();
			}
		});

		return () => {
			cancelAnimationFrame(frame);
			widget.removeEventListener("solve", handleSolve);
			widget.removeEventListener("error", handleError);
		};
	}, [mounted]);

	if (!isActive) {
		return (
			<button
				type="button"
				onClick={() => {
					autoSolveRef.current = true;
					setSelfActive(true);
					onActivate?.();
				}}
				className={cn(
					"flex h-11 w-full cursor-pointer items-center gap-2 rounded-basalt-lg px-2.5 text-left text-sm font-medium text-basalt-foreground transition-colors hover:bg-basalt-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-basalt-ring",
					className,
				)}
			>
				<span
					aria-hidden="true"
					className="size-[18px] shrink-0 rounded-[4px] border border-basalt-border bg-basalt-muted"
				/>
				<span>点击验证</span>
			</button>
		);
	}

	if (!mounted) {
		return <div className={cn("h-11 w-full", className)} />;
	}

	return React.createElement("cap-widget", {
		ref: widgetRef,
		"data-cap-api-endpoint": apiEndpoint,
		"data-cap-i18n-initial-state": "点击验证",
		"data-cap-i18n-verifying-label": "验证中...",
		"data-cap-i18n-solved-label": "验证成功",
		"data-cap-i18n-error-label": "验证失败",
		className: cn("w-full", className),
	});
}
