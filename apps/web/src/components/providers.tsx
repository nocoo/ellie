"use client";

import { LinkProvider, ThemeProvider, TooltipProvider } from "@nocoo/basalt";
import { AccentProvider } from "@nocoo/basalt/providers/accent";
import Link from "next/link";
import { SessionProvider } from "next-auth/react";
import type { ReactNode } from "react";
import { EmailVerificationDialogMount } from "@/components/forum/email-verification-dialog";
import { ForumToastProvider } from "@/components/forum/forum-toast";
import { WriteGateDialogMount } from "@/components/forum/write-gate-dialog";
import { AvatarProvider } from "@/contexts/avatar-context";
import { BrowserThemeSync } from "@/hooks/use-theme";

const ELLIE_PALETTE = { primary: { light: "204 86% 36%", dark: "204 93% 67%" } };

export function Providers({ children }: { children: ReactNode }) {
	return (
		<ThemeProvider>
			<BrowserThemeSync />
			<AccentProvider defaultAccent="primary" persist={false} paletteOverrides={ELLIE_PALETTE}>
				<LinkProvider render={Link}>
					<TooltipProvider>
						<SessionProvider>
							<AvatarProvider>
								<ForumToastProvider>
									{children}
									<EmailVerificationDialogMount />
									<WriteGateDialogMount />
								</ForumToastProvider>
							</AvatarProvider>
						</SessionProvider>
					</TooltipProvider>
				</LinkProvider>
			</AccentProvider>
		</ThemeProvider>
	);
}
