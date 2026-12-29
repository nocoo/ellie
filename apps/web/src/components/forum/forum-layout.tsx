// components/forum/forum-layout.tsx — Forum layout shell
// Ref: 04f §3 — classic Discuz multi-layer header + width-container + compact footer

"use client";

import { SessionProvider } from "next-auth/react";
import type { ReactNode } from "react";
import type { GlobalFooterViewModel } from "@/viewmodels/forum/footer";
import type { HeaderViewModel } from "@/viewmodels/forum/header";
import { ForumHeader } from "./forum-header";
import { SiteFooter } from "./site-footer";

interface ForumLayoutShellProps {
	headerVm: HeaderViewModel;
	footerVm: GlobalFooterViewModel;
	children: ReactNode;
}

export function ForumLayoutShell({ headerVm, footerVm, children }: ForumLayoutShellProps) {
	return (
		<SessionProvider>
			<div
				className="flex min-h-dvh flex-col bg-basalt-background pb-[env(safe-area-inset-bottom)]"
				data-area="forum"
			>
				<a
					href="#main-content"
					className="sr-only focus:not-sr-only focus:fixed focus:top-[calc(env(safe-area-inset-top)+0.5rem)] focus:left-[calc(env(safe-area-inset-left)+0.5rem)] focus:z-[100] focus:rounded-basalt-sm focus:bg-basalt-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-basalt-primary-foreground focus:ring-2 focus:ring-basalt-ring focus:ring-offset-2"
				>
					跳转到主要内容
				</a>
				<ForumHeader vm={headerVm} />
				<main id="main-content" className="flex-1">
					<div className="width-container">
						<div className="py-4 sm:py-6">{children}</div>
					</div>
				</main>
				<SiteFooter vm={footerVm} />
			</div>
		</SessionProvider>
	);
}
