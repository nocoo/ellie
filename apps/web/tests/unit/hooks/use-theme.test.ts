// @vitest-environment happy-dom

import { act, cleanup, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Theme, useTheme } from "@/hooks/use-theme";

let prefersDark = false;
let mqListeners: Set<() => void>;
let matchMediaSpy: ReturnType<typeof vi.fn>;
let themeColorMeta: HTMLMetaElement;
let statusBarMeta: HTMLMetaElement;

function emitSystemThemeChange(dark: boolean) {
	prefersDark = dark;
	act(() => {
		for (const listener of mqListeners) listener();
	});
}

function SsrProbe() {
	const { theme, resolved } = useTheme();
	return createElement("span", null, `${theme}:${resolved}`);
}

function expectChrome(dark: boolean) {
	expect(document.documentElement.classList.contains("dark")).toBe(dark);
	expect(document.documentElement.style.colorScheme).toBe(dark ? "dark" : "light");
	expect(themeColorMeta.getAttribute("content")).toBe(dark ? "hsl(0 0% 10.6%)" : "hsl(0 0% 97%)");
	expect(statusBarMeta.getAttribute("content")).toBe(dark ? "black-translucent" : "default");
}

beforeEach(() => {
	localStorage.clear();
	document.documentElement.className = "";
	document.documentElement.style.colorScheme = "";
	document.head.innerHTML = "";

	themeColorMeta = document.createElement("meta");
	themeColorMeta.name = "theme-color";
	statusBarMeta = document.createElement("meta");
	statusBarMeta.name = "apple-mobile-web-app-status-bar-style";
	document.head.append(themeColorMeta, statusBarMeta);

	prefersDark = false;
	mqListeners = new Set();
	matchMediaSpy = vi.fn(() => ({
		get matches() {
			return prefersDark;
		},
		addEventListener: vi.fn((event: string, cb: () => void) => {
			if (event === "change") mqListeners.add(cb);
		}),
		removeEventListener: vi.fn((event: string, cb: () => void) => {
			if (event === "change") mqListeners.delete(cb);
		}),
	}));
	vi.stubGlobal("matchMedia", matchMediaSpy);
	vi.stubGlobal("getComputedStyle", () => ({
		getPropertyValue: () =>
			document.documentElement.classList.contains("dark") ? "0 0% 10.6%" : "0 0% 97%",
	}));
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe("useTheme", () => {
	it.each<{ stored?: Theme; dark: boolean; theme: Theme; resolved: "light" | "dark" }>([
		{ dark: false, theme: "system", resolved: "light" },
		{ dark: true, theme: "system", resolved: "dark" },
		{ stored: "light", dark: true, theme: "light", resolved: "light" },
		{ stored: "dark", dark: false, theme: "dark", resolved: "dark" },
	])(
		"resolves initial state (stored=$stored, prefersDark=$dark -> $resolved)",
		({ stored, dark, theme, resolved }) => {
			if (stored) localStorage.setItem("theme", stored);
			prefersDark = dark;

			const { result } = renderHook(() => useTheme());
			expect(result.current).toMatchObject({ theme, resolved });
			expect(typeof result.current.setTheme).toBe("function");
			expect(typeof result.current.cycleTheme).toBe("function");
			expectChrome(resolved === "dark");
		},
	);

	it("setTheme updates storage, DOM classes, colorScheme, and browser chrome meta tags", () => {
		const { result } = renderHook(() => useTheme());

		act(() => result.current.setTheme("dark"));
		expect(result.current).toMatchObject({ theme: "dark", resolved: "dark" });
		expect(localStorage.getItem("theme")).toBe("dark");
		expectChrome(true);

		prefersDark = false;
		act(() => result.current.setTheme("system"));
		expect(result.current).toMatchObject({ theme: "system", resolved: "light" });
		expect(localStorage.getItem("theme")).toBeNull();
		expectChrome(false);

		act(() => result.current.setTheme("light"));
		expect(result.current).toMatchObject({ theme: "light", resolved: "light" });
		expect(localStorage.getItem("theme")).toBe("light");
		expectChrome(false);

		prefersDark = true;
		act(() => result.current.setTheme("system"));
		expect(result.current).toMatchObject({ theme: "system", resolved: "dark" });
		expect(localStorage.getItem("theme")).toBeNull();
		expectChrome(true);
	});

	it("cycleTheme cycles system -> light -> dark -> system", () => {
		const { result } = renderHook(() => useTheme());
		expect(result.current.theme).toBe("system");

		for (const [expectedTheme, expectedStorage] of [
			["light", "light"],
			["dark", "dark"],
			["system", null],
		] as const) {
			act(() => result.current.cycleTheme());
			expect(result.current.theme).toBe(expectedTheme);
			expect(localStorage.getItem("theme")).toBe(expectedStorage);
		}
	});

	it("reacts to matchMedia changes only in system mode and removes listener on unmount", () => {
		const { result, rerender, unmount } = renderHook(() => useTheme());
		expect(matchMediaSpy).toHaveBeenCalledWith("(prefers-color-scheme: dark)");
		expect(mqListeners.size).toBe(1);

		const getItemSpy = vi.spyOn(localStorage, "getItem");
		emitSystemThemeChange(true);
		expectChrome(true);
		expect(getItemSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
		rerender();
		expect(result.current.resolved).toBe("dark");

		emitSystemThemeChange(false);
		expectChrome(false);
		rerender();
		expect(result.current.resolved).toBe("light");

		act(() => result.current.setTheme("light"));
		emitSystemThemeChange(true);
		expectChrome(false);
		expect(result.current.resolved).toBe("light");

		unmount();
		expect(mqListeners.size).toBe(0);
	});

	it("synchronizes multiple subscribers and stops notifying after unmount", () => {
		const first = renderHook(() => useTheme());
		const second = renderHook(() => useTheme());

		act(() => first.result.current.setTheme("dark"));
		expect(first.result.current.theme).toBe("dark");
		expect(second.result.current.theme).toBe("dark");

		second.unmount();
		act(() => first.result.current.setTheme("light"));
		expect(first.result.current.theme).toBe("light");
		expect(second.result.current.theme).toBe("dark");
	});

	it("handles SSR snapshots safely when window is undefined", () => {
		const { result, unmount } = renderHook(() => useTheme());
		const { cycleTheme } = result.current;
		unmount();

		vi.stubGlobal("window", undefined);
		expect(renderToString(createElement(SsrProbe))).toBe("<span>system:light</span>");

		// Calling cycleTheme with window undefined exercises getSnapshot's SSR guard.
		cycleTheme();
		expect(localStorage.getItem("theme")).toBe("light");
	});
});
