"use client";

import { Button } from "@nocoo/basalt/components/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@nocoo/basalt/components/dialog";
import { Check, ShieldCheck } from "@nocoo/basalt/icons";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import {
	codeToCtaLabel,
	codeToRedirect,
	getWriteGateOnboardingSteps,
	WRITE_GATE_EVENT,
	type WriteGateEventDetail,
} from "@/viewmodels/forum/write-gate";

export function WriteGateDialogMount() {
	const router = useRouter();
	const [open, setOpen] = useState(false);
	const [detail, setDetail] = useState<WriteGateEventDetail | null>(null);

	useEffect(() => {
		if (typeof window === "undefined") return;
		const handler = (event: Event) => {
			const ce = event as CustomEvent<WriteGateEventDetail>;
			if (ce.detail == null) return;
			setDetail(ce.detail);
			setOpen(true);
		};
		window.addEventListener(WRITE_GATE_EVENT, handler);
		return () => {
			window.removeEventListener(WRITE_GATE_EVENT, handler);
		};
	}, []);

	const onCtaClick = useCallback(() => {
		if (!detail) return;
		const redirect = codeToRedirect(detail.code);
		setOpen(false);
		if (redirect) router.push(redirect);
	}, [detail, router]);

	if (detail == null) return null;

	const ctaLabel = codeToCtaLabel(detail.code);
	const redirectTo = codeToRedirect(detail.code);
	const onboardingSteps = getWriteGateOnboardingSteps(detail.code);

	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2">
						<ShieldCheck className="h-5 w-5 text-basalt-primary" />
						无法发送内容
					</DialogTitle>
					<DialogDescription>{detail.reason}</DialogDescription>
				</DialogHeader>
				{onboardingSteps.length > 0 && (
					<ol
						aria-label="发帖前的引导步骤"
						className="flex items-start gap-2 rounded-basalt-lg bg-basalt-muted/40 px-3 py-4 text-xs"
					>
						{onboardingSteps.map((step, idx) => (
							<li
								key={step.label}
								data-testid={`write-gate-step-${idx + 1}`}
								data-status={step.status}
								className="flex flex-1 flex-col items-center gap-1 text-center"
							>
								<span
									aria-hidden="true"
									className={cn(
										"flex h-6 w-6 items-center justify-center rounded-full border text-basalt-xs font-medium",
										step.status === "done" &&
											"border-basalt-success-solid bg-basalt-success-solid text-basalt-success-solid-foreground",
										step.status === "current" &&
											"border-basalt-primary bg-basalt-primary text-basalt-primary-foreground",
										step.status === "pending" &&
											"border-basalt-muted-foreground/40 bg-basalt-muted text-basalt-muted-foreground",
									)}
								>
									{step.status === "done" ? <Check className="h-3.5 w-3.5" /> : idx + 1}
								</span>
								<span
									className={cn(
										"leading-tight",
										step.status === "done" && "text-basalt-success",
										step.status === "current" && "font-medium text-basalt-foreground",
										step.status === "pending" && "text-basalt-muted-foreground",
									)}
								>
									{step.label}
								</span>
							</li>
						))}
					</ol>
				)}
				<DialogFooter>
					<DialogClose asChild>
						<Button variant="outline">知道了</Button>
					</DialogClose>
					{ctaLabel && redirectTo && (
						<Button type="button" variant="default" onClick={onCtaClick}>
							{ctaLabel}
						</Button>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
