"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { syncBrowserTheme } from "@/lib/theme-init";

export type Theme = "light" | "dark" | "system";

const STORAGE_KEY = "theme";

const listeners: Set<() => void> = new Set();

function emitChange() {
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

function getSnapshot(): Theme {
	if (typeof window === "undefined") return "system";
	return (localStorage.getItem(STORAGE_KEY) as Theme) ?? "system";
}

function getServerSnapshot(): Theme {
	return "system";
}

function getSystemTheme(): "light" | "dark" {
	if (typeof window === "undefined") return "light";
	return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function resolveTheme(theme: Theme): "light" | "dark" {
	return theme === "system" ? getSystemTheme() : theme;
}

function applyTheme(resolved: "light" | "dark") {
	const root = document.documentElement;
	root.classList.toggle("dark", resolved === "dark");
	root.style.colorScheme = resolved;
	syncBrowserTheme();
}

export function useTheme() {
	const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
	const resolved = resolveTheme(theme);

	const setTheme = useCallback((next: Theme) => {
		if (next === "system") {
			localStorage.removeItem(STORAGE_KEY);
		} else {
			localStorage.setItem(STORAGE_KEY, next);
		}
		applyTheme(resolveTheme(next));
		emitChange();
	}, []);

	const cycleTheme = useCallback(() => {
		const current = getSnapshot();
		const order: Theme[] = ["light", "dark", "system"];
		const idx = order.indexOf(current);
		setTheme(order[(idx + 1) % order.length]);
	}, [setTheme]);

	useEffect(() => {
		applyTheme(resolveTheme(getSnapshot()));

		const mq = window.matchMedia("(prefers-color-scheme: dark)");
		const handler = () => {
			if (getSnapshot() === "system") {
				applyTheme(getSystemTheme());
				emitChange();
			}
		};
		mq.addEventListener("change", handler);
		return () => mq.removeEventListener("change", handler);
	}, []);

	return { theme, resolved, setTheme, cycleTheme } as const;
}
