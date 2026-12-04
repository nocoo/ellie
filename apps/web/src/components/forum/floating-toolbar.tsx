"use client";

// Unified floating toolbar — compact horizontal bar at bottom-right.
// Consolidates scroll-to-top, prev/next page, back, jump-to-page,
// and context action (new thread / quick reply) into a single widget.
// All actions have keyboard shortcuts; tooltips show labels + shortcut keys.

import { Popover, PopoverContent, PopoverTrigger } from "@nocoo/basalt/components/popover";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@nocoo/basalt/components/tooltip";
import {
	ArrowUp,
	ChevronLeft,
	ChevronRight,
	Hash,
	MessageSquarePlus,
	SquarePen,
	Undo2,
} from "@nocoo/basalt/icons";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FloatingToolbarProps {
	/** Previous page URL */
	prevHref?: string | null;
	/** Next page URL */
	nextHref?: string | null;
	/** Back/escape URL (e.g. parent forum or home) */
	backHref?: string;
	/** Context action type: "reply" for thread detail, "new-thread" for forum list */
	actionType?: "reply" | "new-thread" | "none";
	/** Callback when context action is triggered */
	onAction?: () => void;
	/** Jump-to-page config (page-based pagination only) */
	jumpPage?: {
		basePath: string;
		pages: number;
		returnTo?: string;
		/** Extra query params to preserve on the jump URL (e.g. `?typeId=N`). */
		extraParams?: Record<string, string>;
	};
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Check if a keyboard event target is an input-like element */
function isInputTarget(e: KeyboardEvent): boolean {
	const t = e.target;
	return (
		t instanceof HTMLInputElement ||
		t instanceof HTMLTextAreaElement ||
		t instanceof HTMLSelectElement ||
		(t instanceof HTMLElement && t.isContentEditable)
	);
}

/** Check if a keyboard event has any modifier keys */
function hasModifier(e: KeyboardEvent): boolean {
	return e.metaKey || e.ctrlKey || e.altKey || e.shiftKey;
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function ToolbarButton({
	onClick,
	disabled,
	label,
	shortcut,
	children,
	className,
}: {
	onClick: () => void;
	disabled?: boolean;
	label: string;
	shortcut?: string;
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<button
					type="button"
					aria-label={label}
					onClick={disabled ? undefined : onClick}
					disabled={disabled}
					className={cn(
						"inline-flex items-center justify-center size-10 rounded-xl transition-colors sm:size-8 sm:rounded-lg",
						disabled
							? "text-basalt-muted-foreground/40 cursor-not-allowed"
							: "text-basalt-muted-foreground hover:text-basalt-foreground hover:bg-basalt-accent cursor-pointer",
						className,
					)}
				>
					{children}
				</button>
			</TooltipTrigger>
			<TooltipContent side="top">
				{label}
				{shortcut && (
					<kbd className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded bg-basalt-background/20 px-1 font-mono text-xs">
						{shortcut}
					</kbd>
				)}
			</TooltipContent>
		</Tooltip>
	);
}

function ToolbarSeparator() {
	return <span className="h-5 w-px bg-basalt-border/60" />;
}

/** Inline jump-to-page popover */
function JumpPagePopover({
	basePath,
	pages,
	open,
	onOpenChange,
	returnTo,
	extraParams,
}: {
	basePath: string;
	pages: number;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	returnTo?: string;
	extraParams?: Record<string, string>;
}) {
	const router = useRouter();
	const [value, setValue] = useState("");
	const inputRef = useRef<HTMLInputElement>(null);

	// Focus input when popover opens; reset value when closed
	useEffect(() => {
		if (open) {
			const timer = setTimeout(() => inputRef.current?.focus(), 50);
			return () => clearTimeout(timer);
		}
		setValue("");
	}, [open]);

	const handleGo = useCallback(() => {
		const page = Number.parseInt(value, 10);
		if (Number.isNaN(page) || page < 1 || page > pages) return;
		onOpenChange(false);
		// Path-segment canonical (reviewer pin):
		//   page 1 → bare basePath
		//   page N → `${basePath}/${N}`
		const path = page > 1 ? `${basePath}/${page}` : basePath;
		const params = new URLSearchParams();
		if (extraParams) {
			for (const [k, v] of Object.entries(extraParams)) params.set(k, v);
		}
		if (returnTo) params.set("returnTo", returnTo);
		const qs = params.toString();
		router.push(qs ? `${path}?${qs}` : path);
	}, [value, pages, basePath, router, onOpenChange, returnTo, extraParams]);

	return (
		<Popover open={open} onOpenChange={onOpenChange}>
			<Tooltip>
				<TooltipTrigger asChild>
					<PopoverTrigger asChild>
						<button
							type="button"
							aria-label="跳页"
							className="inline-flex items-center justify-center w-8 h-8 rounded-md transition-colors text-basalt-muted-foreground hover:text-basalt-foreground hover:bg-basalt-accent cursor-pointer"
						>
							<Hash className="h-4 w-4" />
						</button>
					</PopoverTrigger>
				</TooltipTrigger>
				<TooltipContent side="top">
					跳页
					<kbd className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded bg-basalt-background/20 px-1 font-mono text-xs">
						g
					</kbd>
				</TooltipContent>
			</Tooltip>
			<PopoverContent side="top" sideOffset={8} align="end" className="w-auto p-2">
				<div className="flex items-center gap-1.5">
					<span className="text-xs text-basalt-muted-foreground whitespace-nowrap">第</span>
					<input
						ref={inputRef}
						type="number"
						min={1}
						max={pages}
						aria-label="页码"
						value={value}
						onChange={(e) => setValue(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter" && !e.nativeEvent.isComposing) handleGo();
							if (e.key === "Escape") onOpenChange(false);
						}}
						className="h-7 w-14 rounded-md border border-basalt-border bg-basalt-background px-1.5 text-xs text-center tabular-nums outline-none focus:border-basalt-ring focus:ring-1 focus:ring-basalt-ring/50"
						placeholder={`1-${pages}`}
					/>
					<span className="text-xs text-basalt-muted-foreground">页</span>
					<button
						type="button"
						onClick={handleGo}
						className="inline-flex h-7 items-center rounded-md bg-basalt-primary px-2.5 text-xs font-medium text-basalt-primary-foreground hover:bg-basalt-primary/90 transition-colors cursor-pointer"
					>
						跳转
					</button>
				</div>
			</PopoverContent>
		</Popover>
	);
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function FloatingToolbar({
	prevHref,
	nextHref,
	backHref,
	actionType = "none",
	onAction,
	jumpPage,
}: FloatingToolbarProps) {
	const router = useRouter();
	const [showScrollTop, setShowScrollTop] = useState(false);
	const [jumpPageOpen, setJumpPageOpen] = useState(false);
	const canJumpPage = !!jumpPage && jumpPage.pages > 1;

	// Track scroll position
	useEffect(() => {
		const handleScroll = () => {
			setShowScrollTop(window.scrollY > 300);
		};
		window.addEventListener("scroll", handleScroll, { passive: true });
		handleScroll();
		return () => window.removeEventListener("scroll", handleScroll);
	}, []);

	const scrollToTop = useCallback(() => {
		window.scrollTo({ top: 0, behavior: "smooth" });
	}, []);

	// Keyboard shortcuts — dispatch table to keep complexity low
	useEffect(() => {
		const nav = (href: string | null | undefined) => href && router.push(href);

		const keyActions = new Map<string, () => void>([
			["[", () => nav(prevHref)],
			["ArrowLeft", () => nav(prevHref)],
			["]", () => nav(nextHref)],
			["ArrowRight", () => nav(nextHref)],
			["Escape", () => nav(backHref)],
			["Backspace", () => nav(backHref)],
			["t", scrollToTop],
		]);
		if (actionType === "reply" && onAction) keyActions.set("r", onAction);
		if (actionType === "new-thread" && onAction) keyActions.set("n", onAction);
		if (canJumpPage) keyActions.set("g", () => setJumpPageOpen((prev) => !prev));

		const handleKeyDown = (e: KeyboardEvent) => {
			if (e.defaultPrevented || e.isComposing || isInputTarget(e) || hasModifier(e)) return;
			if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
			const action = keyActions.get(e.key);
			if (action) {
				e.preventDefault();
				action();
			}
		};

		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [router, prevHref, nextHref, backHref, actionType, onAction, scrollToTop, canJumpPage]);

	const showAction = actionType !== "none" && onAction;

	return (
		<div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-40">
			<TooltipProvider delayDuration={300}>
				<fieldset
					aria-label="阅读工具"
					className="flex items-center gap-0.5 rounded-2xl bg-basalt-card/95 backdrop-blur-sm border border-basalt-border shadow-lg px-1 py-1 sm:rounded-xl"
				>
					{/* Scroll to top */}
					<ToolbarButton
						onClick={scrollToTop}
						disabled={!showScrollTop}
						label="回到顶部"
						shortcut="t"
					>
						<ArrowUp className="h-4 w-4" />
					</ToolbarButton>

					<ToolbarSeparator />

					{/* Prev page */}
					<ToolbarButton
						onClick={() => prevHref && router.push(prevHref)}
						disabled={!prevHref}
						label="上一页"
						shortcut="["
					>
						<ChevronLeft className="h-4 w-4" />
					</ToolbarButton>

					{/* Next page */}
					<ToolbarButton
						onClick={() => nextHref && router.push(nextHref)}
						disabled={!nextHref}
						label="下一页"
						shortcut="]"
					>
						<ChevronRight className="h-4 w-4" />
					</ToolbarButton>

					{/* Jump to page (page-based pagination only) */}
					{canJumpPage && jumpPage && (
						<JumpPagePopover
							basePath={jumpPage.basePath}
							pages={jumpPage.pages}
							returnTo={jumpPage.returnTo}
							extraParams={jumpPage.extraParams}
							open={jumpPageOpen}
							onOpenChange={setJumpPageOpen}
						/>
					)}

					<ToolbarSeparator />

					{/* Back */}
					{backHref && (
						<ToolbarButton onClick={() => router.push(backHref)} label="返回" shortcut="Esc">
							<Undo2 className="h-4 w-4" />
						</ToolbarButton>
					)}

					{/* Context action */}
					{showAction && (
						<>
							{backHref && <ToolbarSeparator />}
							<ToolbarButton
								onClick={onAction}
								label={actionType === "reply" ? "快速回帖" : "发表新帖"}
								shortcut={actionType === "reply" ? "r" : "n"}
								className="text-basalt-primary hover:text-basalt-primary hover:bg-basalt-primary/10"
							>
								{actionType === "reply" ? (
									<MessageSquarePlus className="h-4 w-4" />
								) : (
									<SquarePen className="h-4 w-4" />
								)}
							</ToolbarButton>
						</>
					)}
				</fieldset>
			</TooltipProvider>
		</div>
	);
}
