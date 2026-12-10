"use client";

import { Button } from "@nocoo/basalt/components/button";
import { Maximize2, Minimize2 } from "@nocoo/basalt/icons";
import { useCallback, useEffect, useState } from "react";
import { HeaderTooltip } from "./header-links";

type WidthMode = "fixed" | "full";

const STORAGE_KEY = "ellie-width-mode";

export function WidthToggle() {
	const [mode, setMode] = useState<WidthMode>("fixed");

	useEffect(() => {
		const stored = localStorage.getItem(STORAGE_KEY) as WidthMode | null;
		const initial = stored === "full" ? "full" : "fixed";
		setMode(initial);
		document.documentElement.dataset.widthMode = initial;
	}, []);

	const toggleMode = useCallback(() => {
		const next = mode === "fixed" ? "full" : "fixed";
		setMode(next);
		localStorage.setItem(STORAGE_KEY, next);
		document.documentElement.dataset.widthMode = next;
	}, [mode]);

	const Icon = mode === "fixed" ? Maximize2 : Minimize2;
	const label = mode === "fixed" ? "切换全屏宽度" : "切换固定宽度";

	return (
		<HeaderTooltip label={label}>
			<Button variant="ghost" size="icon" onClick={toggleMode} aria-label={label}>
				<Icon className="h-4 w-4" aria-hidden="true" strokeWidth={1.5} />
			</Button>
		</HeaderTooltip>
	);
}
