"use client";

import { isImeComposing } from "@ellie/shared";
import { Button } from "@nocoo/basalt/components/button";
import { Input } from "@nocoo/basalt/components/input";
import { Popover, PopoverContent, PopoverTrigger } from "@nocoo/basalt/components/popover";
import { ChevronDown } from "@nocoo/basalt/icons";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

interface JumpToPageProps {
	page: number;
	pages: number;
	basePath: string;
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
				<Button
					type="button"
					variant="outline"
					size="sm"
					aria-label={`${page} / ${pages} 页，点击快速跳页`}
					title="点击快速跳页"
					data-testid="jump-to-page-trigger"
					className="shrink-0 tabular-nums text-basalt-muted-foreground"
				>
					<span>
						{page} / {pages} 页
					</span>
					<ChevronDown className="size-3.5 opacity-70" aria-hidden="true" />
				</Button>
			</PopoverTrigger>
			<PopoverContent side="bottom" align="end" sideOffset={6} className="w-auto p-3">
				<div className="flex items-center gap-2 whitespace-nowrap">
					<span className="text-xs text-basalt-muted-foreground">跳至第</span>
					<Input
						ref={inputRef}
						type="number"
						min={1}
						max={pages}
						aria-label="目标页码"
						placeholder={`1-${pages}`}
						value={value}
						onChange={(e) => setValue(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter" && !isImeComposing(e.nativeEvent)) handleGo();
							if (e.key === "Escape") setOpen(false);
						}}
						size="sm"
						className="w-16 text-center tabular-nums"
					/>
					<span className="text-xs text-basalt-muted-foreground">页</span>
					<Button size="sm" onClick={handleGo}>
						跳转
					</Button>
				</div>
			</PopoverContent>
		</Popover>
	);
}
