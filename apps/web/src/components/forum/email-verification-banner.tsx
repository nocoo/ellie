import { buttonVariants } from "@nocoo/basalt/components/button";
import Link from "next/link";
import type { SelfForumUser } from "@/lib/forum-self";
import { pickEmailVerificationBannerVm } from "@/viewmodels/forum/email-verification-banner";

export interface EmailVerificationBannerProps {
	self: SelfForumUser | null;
}

export function EmailVerificationBanner({ self }: EmailVerificationBannerProps) {
	const vm = pickEmailVerificationBannerVm(self);
	if (!vm.visible) return null;
	return (
		<output
			aria-live="polite"
			className="mb-3 flex flex-col gap-2 rounded-md border border-amber-300/60 bg-amber-50 p-3 text-amber-900 text-sm sm:flex-row sm:items-center sm:justify-between dark:border-amber-700/40 dark:bg-amber-950/30 dark:text-amber-100"
		>
			<div className="flex flex-col gap-0.5">
				<span className="font-medium">{vm.title}</span>
				<span className="text-amber-900/80 dark:text-amber-100/80">{vm.body}</span>
			</div>
			<Link
				prefetch={false}
				href={vm.ctaHref}
				className={buttonVariants({
					variant: "default",
					size: "sm",
					className: "self-start sm:self-auto",
				})}
			>
				{vm.ctaLabel}
			</Link>
		</output>
	);
}
