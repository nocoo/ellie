// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
	installLegacyDiscuzStubs,
	LEGACY_DISCUZ_STUB_NAMES,
	LEGACY_DISCUZ_STUBS_SCRIPT,
	type LegacyDiscuzStubTarget,
} from "@/lib/legacy-discuz-stubs";

describe("installLegacyDiscuzStubs", () => {
	it("installs all three legacy globals on an empty target", () => {
		const target: LegacyDiscuzStubTarget = {};
		const installed = installLegacyDiscuzStubs(target);

		expect(installed.sort()).toEqual(["thumbImg", "attachimg", "img_onmouseoverfunc"].sort());
		for (const name of LEGACY_DISCUZ_STUB_NAMES) {
			expect(typeof target[name]).toBe("function");
		}
	});

	it("returns undefined for the no-op stubs (no DOM side-effects)", () => {
		const target: LegacyDiscuzStubTarget = {};
		installLegacyDiscuzStubs(target);

		for (const name of LEGACY_DISCUZ_STUB_NAMES) {
			const fn = target[name] as (...args: unknown[]) => unknown;
			expect(fn(undefined)).toBeUndefined();
			expect(fn({}, "load")).toBeUndefined();
		}
	});

	it("preserves existing functions instead of overwriting them", () => {
		const original = () => "kept";
		const target: LegacyDiscuzStubTarget = { thumbImg: original };

		const installed = installLegacyDiscuzStubs(target);

		expect(target.thumbImg).toBe(original);
		expect(installed).not.toContain("thumbImg");
		expect(installed.sort()).toEqual(["attachimg", "img_onmouseoverfunc"].sort());
	});

	it("is idempotent: a second call installs nothing new", () => {
		const target: LegacyDiscuzStubTarget = {};
		installLegacyDiscuzStubs(target);
		const second = installLegacyDiscuzStubs(target);
		expect(second).toEqual([]);
	});

	it("treats non-function values as 'not installed' and replaces them", () => {
		const target: LegacyDiscuzStubTarget = { thumbImg: "stringified" };
		installLegacyDiscuzStubs(target);
		expect(typeof target.thumbImg).toBe("function");
	});
});

describe("LEGACY_DISCUZ_STUBS_SCRIPT (inline IIFE)", () => {
	beforeEach(() => {
		for (const name of LEGACY_DISCUZ_STUB_NAMES) {
			(window as unknown as Record<string, unknown>)[name] = undefined;
		}
	});

	afterEach(() => {
		for (const name of LEGACY_DISCUZ_STUB_NAMES) {
			(window as unknown as Record<string, unknown>)[name] = undefined;
		}
	});

	function evalScript() {
		new Function(LEGACY_DISCUZ_STUBS_SCRIPT)();
	}

	it("defines all three legacy globals on window", () => {
		evalScript();
		const w = window as unknown as Record<string, unknown>;
		expect(typeof w.thumbImg).toBe("function");
		expect(typeof w.attachimg).toBe("function");
		expect(typeof w.img_onmouseoverfunc).toBe("function");
	});

	it("does not throw when invoked from an inline image handler", () => {
		evalScript();
		const img = document.createElement("img");
		const w = window as unknown as Record<string, (...args: unknown[]) => unknown>;
		expect(() => w.thumbImg(img)).not.toThrow();
		expect(() => w.attachimg(img, "load")).not.toThrow();
		expect(() => w.img_onmouseoverfunc(img)).not.toThrow();
	});

	it("does not overwrite a function already defined on window", () => {
		const w = window as unknown as Record<string, unknown>;
		const original = () => "real";
		w.thumbImg = original;

		evalScript();

		expect(w.thumbImg).toBe(original);
		expect(typeof w.attachimg).toBe("function");
		expect(typeof w.img_onmouseoverfunc).toBe("function");
	});

	it("is safely idempotent: running the script twice changes nothing", () => {
		evalScript();
		const first = window.thumbImg;
		evalScript();
		expect(window.thumbImg).toBe(first);
	});

	it("triggers an actual <img> onload without console ReferenceError", () => {
		evalScript();
		const img = document.createElement("img");
		img.setAttribute("onload", "thumbImg(this)");
		const handler = img.onload as ((ev: Event) => unknown) | null;
		const w = window as unknown as Record<string, (...args: unknown[]) => unknown>;
		expect(() => w.thumbImg(img)).not.toThrow();
		if (typeof handler === "function") {
			expect(() => handler.call(img, new Event("load"))).not.toThrow();
		}
	});
});
