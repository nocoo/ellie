// components/forum/jump-to-page.tsx — Unified h-8 Popover jump-to-page pill
"use client";

import { Button } from "@nocoo/basalt/components/button";
import { Popover, PopoverContent, PopoverTrigger } from "@nocoo/basalt/components/popover";
import { ChevronDown } from "@nocoo/basalt/icons";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

interface JumpToPageProps {
	page: number;
	pages: number;
	basePath: string;
	/** Extra query params to append to the navigation URL (e.g. returnTo, typeId). */
	extraParams?: Record<string, string>;
}

export function JumpToPage({ page, pages, basePath, extraParams }: JumpToPageProps) {
	const router = useRouter();
	const [open, setOpen] = useState(false);
	const [value, setValue] = useState("");
	const inputRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		if (open) {
			const timer = setTimeout(() => inputRef.current?.focus(), 40);
			return () => clearTimeout(timer);
		}
		setValue("");
	}, [open]);

	function handleGo() {
		const target = Number.parseInt(value, 10);
		if (Number.isNaN(target) || target < 1 || target > pages) return;
		setOpen(false);
		const path = target > 1 ? `${basePath}/${target}` : basePath;
		if (!extraParams) {
			router.push(path);
			return;
		}
		const params = new URLSearchParams();
		for (const [k, v] of Object.entries(extraParams)) params.set(k, v);
		const qs = params.toString();
		router.push(qs ? `${path}?${qs}` : path);
	}

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<button
					type="button"
					aria-label={`当前第 ${page} 页，共 ${pages} 页，点击快速跳页`}
					title="点击快速跳页"
					data-testid="jump-to-page-trigger"
					className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-basalt-border bg-basalt-card px-2.5 text-xs font-medium text-basalt-muted-foreground tabular-nums transition-colors hover:border-basalt-border/80 hover:bg-basalt-accent/60 hover:text-basalt-foreground"
				>
					<span>
						{page} / {pages} 页
					</span>
					<ChevronDown className="size-3.5 opacity-70" aria-hidden="true" />
				</button>
			</PopoverTrigger>
			<PopoverContent side="bottom" align="end" sideOffset={6} className="w-auto p-2.5">
				<div className="flex items-center gap-1.5 whitespace-nowrap">
					<span className="text-xs text-basalt-muted-foreground">跳至第</span>
					<input
						ref={inputRef}
						type="number"
						min={1}
						max={pages}
						aria-label="目标页码"
						placeholder={`1-${pages}`}
						value={value}
						onChange={(e) => setValue(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter" && !e.nativeEvent.isComposing) handleGo();
							if (e.key === "Escape") setOpen(false);
						}}
						className="h-7 w-14 rounded-md border border-basalt-border bg-basalt-background px-1.5 text-center text-xs tabular-nums outline-none focus:border-basalt-ring focus:ring-1 focus:ring-basalt-ring/50"
					/>
					<span className="text-xs text-basalt-muted-foreground">页</span>
					<Button size="sm" className="h-7 px-2.5 text-xs" onClick={handleGo}>
						跳转
					</Button>
				</div>
			</PopoverContent>
		</Popover>
	);
}
