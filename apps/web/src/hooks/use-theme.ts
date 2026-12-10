"use client";

import { type BasaltTheme, useTheme as useBasaltTheme } from "@nocoo/basalt/providers/theme";
import { useCallback, useEffect, useState } from "react";
import { syncBrowserTheme } from "@/lib/theme-init";

export type Theme = BasaltTheme;

const ORDER: Theme[] = ["light", "dark", "system"];

function readSystemTheme(): "light" | "dark" {
	if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "light";
	return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function useSystemTheme(enabled: boolean): "light" | "dark" {
	const [system, setSystem] = useState<"light" | "dark">(readSystemTheme);
	useEffect(() => {
		if (!enabled || typeof window === "undefined" || typeof window.matchMedia !== "function")
			return;
		const mq = window.matchMedia("(prefers-color-scheme: dark)");
		const sync = () => setSystem(mq.matches ? "dark" : "light");
		sync();
		mq.addEventListener("change", sync);
		return () => mq.removeEventListener("change", sync);
	}, [enabled]);
	return system;
}

export function useTheme() {
	const { theme, setTheme } = useBasaltTheme();
	const system = useSystemTheme(theme === "system");
	const resolved: "light" | "dark" = theme === "system" ? system : theme;

	const cycleTheme = useCallback(() => {
		const idx = ORDER.indexOf(theme);
		setTheme(ORDER[(idx + 1) % ORDER.length]);
	}, [theme, setTheme]);

	return { theme, resolved, setTheme, cycleTheme } as const;
}

export function BrowserThemeSync() {
	const { resolved } = useTheme();
	useEffect(() => {
		document.documentElement.style.colorScheme = resolved;
		syncBrowserTheme();
	}, [resolved]);
	return null;
}
