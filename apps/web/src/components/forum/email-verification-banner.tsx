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
			className="mb-3 flex flex-col gap-2 rounded-basalt-md border border-basalt-warning/40 bg-basalt-warning-tint p-3 text-basalt-warning text-sm sm:flex-row sm:items-center sm:justify-between"
		>
			<div className="flex flex-col gap-1">
				<span className="font-medium">{vm.title}</span>
				<span className="text-basalt-warning/85">{vm.body}</span>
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
