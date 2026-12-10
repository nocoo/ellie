// @vitest-environment happy-dom
import { ThemeProvider } from "@nocoo/basalt";
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrowserThemeSync, type Theme, useTheme } from "@/hooks/use-theme";

let prefersDark = false;
let mqListeners: Set<() => void>;

function setSystemDark(dark: boolean) {
	prefersDark = dark;
	for (const fn of [...mqListeners]) fn();
}

function wrapper({ children }: { children: ReactNode }) {
	return createElement(ThemeProvider, null, createElement(BrowserThemeSync), children);
}

function SsrProbe() {
	const { theme, resolved } = useTheme();
	return createElement("span", null, `${theme}:${resolved}`);
}

describe("useTheme (Basalt ThemeProvider adapter)", () => {
	beforeEach(() => {
		prefersDark = false;
		mqListeners = new Set();
		localStorage.clear();
		document.documentElement.className = "";
		document.documentElement.style.colorScheme = "";
		document.head.innerHTML =
			'<meta name="theme-color" content="" /><meta name="apple-mobile-web-app-status-bar-style" content="" />';
		vi.stubGlobal("matchMedia", () => ({
			get matches() {
				return prefersDark;
			},
			addEventListener: (_e: string, fn: () => void) => mqListeners.add(fn),
			removeEventListener: (_e: string, fn: () => void) => mqListeners.delete(fn),
		}));
	});

	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
	});

	it("resolves system/light/dark themes, cycles light -> dark -> system, and syncs colorScheme + meta tags", () => {
		const { result } = renderHook(() => useTheme(), { wrapper });
		expect(result.current.theme).toBe("system");
		expect(result.current.resolved).toBe("light");
		expect(document.documentElement.style.colorScheme).toBe("light");

		act(() => setSystemDark(true));
		expect(result.current.resolved).toBe("dark");
		expect(document.documentElement.classList.contains("dark")).toBe(true);
		expect(document.documentElement.style.colorScheme).toBe("dark");
		expect(
			document
				.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')
				?.getAttribute("content"),
		).toBe("black-translucent");

		const sequence: Array<[Theme, "light" | "dark"]> = [
			["light", "light"],
			["dark", "dark"],
			["system", "dark"],
		];
		for (const [expectedTheme, expectedResolved] of sequence) {
			act(() => result.current.cycleTheme());
			expect(result.current.theme).toBe(expectedTheme);
			expect(result.current.resolved).toBe(expectedResolved);
			expect(document.documentElement.style.colorScheme).toBe(expectedResolved);
		}
	});

	it("renders safely during SSR without window", () => {
		const origWindow = globalThis.window;
		// @ts-expect-error simulating SSR without window
		globalThis.window = undefined;
		try {
			const html = renderToString(createElement(ThemeProvider, null, createElement(SsrProbe)));
			expect(html).toContain("system:light");
		} finally {
			globalThis.window = origWindow;
		}
	});

	it("cleans up matchMedia listener on unmount", () => {
		const { unmount } = render(createElement(wrapper, null, createElement("div")));
		expect(mqListeners.size).toBeGreaterThan(0);
		unmount();
		expect(mqListeners.size).toBe(0);
	});
});
