import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Match @nocoo/basalt's custom theme tokens so twMerge does not treat
// `text-basalt-xs` etc. as text-color utilities and drop them on merge.
const twMerge = extendTailwindMerge({
	override: {
		conflictingClassGroups: {
			"font-size": [],
		},
	},
	extend: {
		theme: {
			spacing: [(value: string) => value.startsWith("basalt-")],
			radius: [(value: string) => value.startsWith("basalt-")],
			shadow: [(value: string) => value.startsWith("basalt-")],
			leading: [(value: string) => value.startsWith("basalt-")],
			font: [(value: string) => value.startsWith("basalt-")],
			text: [
				"basalt-xs",
				"basalt-sm",
				"basalt-md",
				"basalt-base",
				"basalt-lg",
				"basalt-xl",
				"basalt-2xl",
				"basalt-3xl",
				"basalt-4xl",
				"basalt-5xl",
				"basalt-6xl",
				"basalt-7xl",
				"basalt-8xl",
				"basalt-9xl",
				"basalt-10xl",
			],
		},
	},
});

export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}
