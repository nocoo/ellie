"use client";

import { Toaster, toast } from "@nocoo/basalt/components/toast";
import type { ReactNode } from "react";

interface ToastOptions {
	title: string;
	description?: string;
}

interface ForumToastApi {
	success: (options: string | ToastOptions) => void;
	error: (options: string | ToastOptions) => void;
	info: (options: string | ToastOptions) => void;
}

function normalize(options: string | ToastOptions): { title: string; description?: string } {
	return typeof options === "string" ? { title: options } : options;
}

const FORUM_TOAST_API: ForumToastApi = {
	success(options) {
		const { title, description } = normalize(options);
		toast.success(title, { description, duration: 5000 });
	},
	error(options) {
		const { title, description } = normalize(options);
		toast.danger(title, { description, duration: 9000 });
	},
	info(options) {
		const { title, description } = normalize(options);
		toast.info(title, { description, duration: 5000 });
	},
};

export function ForumToastProvider({ children }: { children: ReactNode }) {
	return (
		<>
			{children}
			<Toaster
				position="top-right"
				duration={5000}
				visibleToasts={4}
				containerAriaLabel="操作提示"
			/>
		</>
	);
}

export function useForumToast(): ForumToastApi {
	return FORUM_TOAST_API;
}
