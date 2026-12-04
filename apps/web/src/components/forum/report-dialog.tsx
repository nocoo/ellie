"use client";

// components/forum/report-dialog.tsx — Post report dialog with three-step verification

import { Button } from "@nocoo/basalt/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@nocoo/basalt/components/dialog";
import { AlertCircle, CheckCircle2, CircleDot, Flag, Loader2 } from "@nocoo/basalt/icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { CapWidget } from "@/components/cap-widget";
import { useForumToast } from "@/components/forum/forum-toast";
import { resolveCapApiEndpoint } from "@/lib/cap-endpoint";
import { cn } from "@/lib/utils";
import {
	ApiError,
	REPORT_REASONS,
	type ReportReason,
	type ReportTargetType,
	submitReport,
} from "@/viewmodels/forum/report";
import { writeGatePreflight } from "@/viewmodels/forum/write-gate";

const CAP_API_ENDPOINT = resolveCapApiEndpoint();

// Type-aware copy. Keys correspond to ReportTargetType.
const TYPE_COPY: Record<
	ReportTargetType,
	{
		title: string;
		permissionPassed: string;
		duplicate: string;
		cannotSelf: string;
		notFound: string;
	}
> = {
	thread: {
		title: "举报主题",
		permissionPassed: "您有权限举报此主题",
		duplicate: "您已经举报过这个主题了",
		cannotSelf: "不能举报自己的主题",
		notFound: "主题不存在",
	},
	post: {
		title: "举报回帖",
		permissionPassed: "您有权限举报此回复",
		duplicate: "您已经举报过这条回复了",
		cannotSelf: "不能举报自己的回复",
		notFound: "回复不存在",
	},
	user: {
		title: "举报用户",
		permissionPassed: "您有权限举报此用户",
		duplicate: "您已经举报过这位用户了",
		cannotSelf: "不能举报自己",
		notFound: "用户不存在",
	},
};

interface ReportDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	targetType: ReportTargetType;
	targetId: number;
	/** Called after successful report submission */
	onSuccess?: () => void;
}

/** Map a submit error to a user-facing message using the active type-aware copy. */
function mapSubmitError(err: unknown, copy: (typeof TYPE_COPY)[ReportTargetType]): string {
	if (!(err instanceof ApiError)) {
		return "网络错误，请重试";
	}
	switch (err.code) {
		case "DUPLICATE_REPORT":
			return copy.duplicate;
		case "CANNOT_REPORT_SELF":
			return copy.cannotSelf;
		case "TARGET_NOT_FOUND":
			return copy.notFound;
		default:
			return err.message || "提交失败，请重试";
	}
}

type Step = "permission" | "captcha" | "reason";

interface StepState {
	permission: "pending" | "loading" | "passed" | "failed";
	permissionError?: string;
	captcha: "pending" | "passed";
	reason: ReportReason | null;
}

const CAP_CONFIGURED = Boolean(CAP_API_ENDPOINT);

export function ReportDialog({
	open,
	onOpenChange,
	targetType,
	targetId,
	onSuccess,
}: ReportDialogProps) {
	const copy = TYPE_COPY[targetType];
	const toast = useForumToast();
	const [step, setStep] = useState<StepState>({
		permission: "pending",
		captcha: "pending",
		reason: null,
	});
	const [submitting, setSubmitting] = useState(false);
	const submittingRef = useRef(false);
	const successRef = useRef(false);
	const [error, setError] = useState<string | null>(null);
	const [success, setSuccess] = useState(false);
	const [capToken, setCapToken] = useState<string | null>(null);
	const [widgetKey, setWidgetKey] = useState(0);
	const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const resetCap = () => {
		setCapToken(null);
		setWidgetKey((key) => key + 1);
		setStep((prev) => ({ ...prev, captcha: "pending" }));
	};

	// Cleanup timer on unmount or when dialog closes
	useEffect(() => {
		if (!open && closeTimerRef.current) {
			clearTimeout(closeTimerRef.current);
			closeTimerRef.current = null;
		}
		return () => {
			if (closeTimerRef.current) {
				clearTimeout(closeTimerRef.current);
				closeTimerRef.current = null;
			}
		};
	}, [open]);

	// Reset state when dialog opens
	useEffect(() => {
		if (open) {
			// Clear any pending close timer when reopening
			if (closeTimerRef.current) {
				clearTimeout(closeTimerRef.current);
				closeTimerRef.current = null;
			}
			setStep({
				permission: "pending",
				captcha: "pending",
				reason: null,
			});
			setSubmitting(false);
			submittingRef.current = false;
			successRef.current = false;
			setError(null);
			setSuccess(false);
			setCapToken(null);
		}
	}, [open]);

	// Check permission when dialog opens — uses unified write-gate
	useEffect(() => {
		if (!open) return;
		let cancelled = false;

		const check = async () => {
			setStep((prev) => ({ ...prev, permission: "loading" }));
			// Unified write-gate preflight: checks email + posting restrictions.
			// If blocked, the global WriteGateDialogMount handles the message.
			const blocked = await writeGatePreflight(null, "report");
			if (cancelled) return;
			if (blocked) {
				// Write-gate dialog is already showing — close the report dialog
				onOpenChange(false);
				return;
			}
			setStep((prev) => ({ ...prev, permission: "passed" }));
		};

		check();
		return () => {
			cancelled = true;
		};
	}, [open, onOpenChange]);

	const handleCapSolve = useCallback((token: string) => {
		setCapToken(token);
		setStep((prev) => ({ ...prev, captcha: "passed" }));
	}, []);

	const handleCapError = useCallback(() => {
		setCapToken(null);
		setWidgetKey((key) => key + 1);
		setStep((prev) => ({ ...prev, captcha: "pending" }));
	}, []);

	const handleReasonSelect = useCallback((reason: ReportReason) => {
		setStep((prev) => ({ ...prev, reason }));
	}, []);

	const canSubmit =
		!success &&
		step.permission === "passed" &&
		CAP_CONFIGURED &&
		step.captcha === "passed" &&
		step.reason !== null;

	const handleSubmit = async () => {
		if (!canSubmit || submittingRef.current) return;

		submittingRef.current = true;
		setSubmitting(true);
		setError(null);

		try {
			await submitReport({
				targetType,
				targetId,
				reason: step.reason as ReportReason,
				capToken: capToken ?? undefined,
			});
			successRef.current = true;
			setSuccess(true);
			onSuccess?.();
			toast.success("举报已提交");
			// Auto-close after showing success message
			closeTimerRef.current = setTimeout(() => {
				onOpenChange(false);
			}, 1500);
		} catch (err) {
			submittingRef.current = false;
			resetCap();
			const message = mapSubmitError(err, copy);
			setError(message);
			toast.error({ title: "举报提交失败", description: message });
		} finally {
			setSubmitting(false);
		}
	};

	// Step indicator helper
	const getStepIcon = (_stepName: Step, state: "pending" | "loading" | "passed" | "failed") => {
		if (state === "loading") {
			return (
				<Loader2 className="h-4 w-4 animate-spin text-basalt-muted-foreground" aria-hidden="true" />
			);
		}
		if (state === "passed") {
			return <CheckCircle2 className="h-4 w-4 text-basalt-success" aria-hidden="true" />;
		}
		if (state === "failed") {
			return <AlertCircle className="h-4 w-4 text-basalt-destructive" aria-hidden="true" />;
		}
		return <CircleDot className="h-4 w-4 text-basalt-muted-foreground" aria-hidden="true" />;
	};

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (submittingRef.current && !successRef.current) return;
				onOpenChange(next);
			}}
		>
			<DialogContent className="flex flex-col overflow-hidden sm:max-w-lg" aria-busy={submitting}>
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2">
						<Flag className="h-5 w-5 text-basalt-destructive" aria-hidden="true" />
						{copy.title}
					</DialogTitle>
					<DialogDescription>请完成以下步骤提交举报</DialogDescription>
				</DialogHeader>

				<div className="min-h-0 overflow-y-auto overscroll-contain space-y-5 py-2">
					{/* Step 1: Permission check */}
					<div className="space-y-2">
						<div className="flex items-center gap-2 text-sm font-medium">
							{getStepIcon("permission", step.permission)}
							<span>检查权限</span>
						</div>
						{step.permission === "loading" && (
							<p className="text-sm text-basalt-muted-foreground pl-6">正在检查...</p>
						)}
						{step.permission === "passed" && (
							<p className="text-sm text-basalt-success pl-6">{copy.permissionPassed}</p>
						)}
						{step.permission === "failed" && (
							<p className="text-sm text-basalt-destructive pl-6">{step.permissionError}</p>
						)}
					</div>

					{/* Step 2: Captcha — REQUIRED. If CAP is not configured, fail-closed
					    with an error so the user knows reporting is unavailable. */}
					{step.permission === "passed" && !CAP_CONFIGURED && (
						<div
							role="alert"
							className="flex items-center gap-2 p-3 rounded-lg bg-basalt-destructive/10 text-basalt-destructive text-sm"
						>
							<AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
							<span>人机验证服务未就绪，暂时无法举报，请稍后再试或联系管理员。</span>
						</div>
					)}
					{CAP_CONFIGURED && step.permission === "passed" && (
						<div className="space-y-2">
							<div className="flex items-center gap-2 text-sm font-medium">
								{getStepIcon("captcha", step.captcha)}
								<span>人机验证</span>
							</div>
							{step.captcha === "pending" && (
								<div className="pl-6">
									<CapWidget
										key={widgetKey}
										apiEndpoint={CAP_API_ENDPOINT}
										onSolve={handleCapSolve}
										onError={handleCapError}
									/>
								</div>
							)}
							{step.captcha === "passed" && (
								<p className="text-sm text-basalt-success pl-6">验证成功</p>
							)}
						</div>
					)}

					{/* Step 3: Reason selection (only after CAPTCHA passes) */}
					{step.permission === "passed" && CAP_CONFIGURED && step.captcha === "passed" && (
						<div className="space-y-2">
							<div className="flex items-center gap-2 text-sm font-medium">
								{step.reason ? (
									<CheckCircle2 className="h-4 w-4 text-basalt-success" aria-hidden="true" />
								) : (
									<CircleDot className="h-4 w-4 text-basalt-muted-foreground" aria-hidden="true" />
								)}
								<span>选择举报理由</span>
							</div>
							<div className="space-y-2 pl-6">
								{REPORT_REASONS.map((reason) => (
									<button
										key={reason}
										type="button"
										className={cn(
											"w-full flex items-center gap-3 px-3 py-2 rounded-lg border transition-colors text-left text-sm",
											step.reason === reason
												? "border-basalt-primary bg-basalt-primary/5"
												: "border-basalt-border hover:border-basalt-primary/50",
										)}
										onClick={() => handleReasonSelect(reason)}
										disabled={submitting || success}
										aria-pressed={step.reason === reason}
									>
										<div
											className={cn(
												"h-4 w-4 rounded-full border-2 flex items-center justify-center",
												step.reason === reason
													? "border-basalt-primary bg-basalt-primary"
													: "border-basalt-muted-foreground/50",
											)}
										>
											{step.reason === reason && (
												<div className="h-1.5 w-1.5 rounded-full bg-basalt-primary-foreground" />
											)}
										</div>
										<span>{reason}</span>
									</button>
								))}
							</div>
						</div>
					)}

					{/* Success message */}
					{success && (
						<div
							role="status"
							className="flex items-center gap-2 p-3 rounded-lg bg-basalt-success/15 dark:bg-basalt-success/20 text-basalt-success text-sm"
						>
							<CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
							<span>举报提交成功，感谢您的反馈</span>
						</div>
					)}

					{error && (
						<div
							role="alert"
							className="flex items-center gap-2 p-3 rounded-lg bg-basalt-destructive/10 text-basalt-destructive text-sm"
						>
							<AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
							<span>{error}</span>
						</div>
					)}
				</div>

				<DialogFooter>
					<Button variant="ghost" onClick={() => onOpenChange(false)} disabled={submitting}>
						{success ? "完成" : "取消"}
					</Button>
					<Button
						onClick={() => void handleSubmit()}
						disabled={!canSubmit || submitting}
						aria-busy={submitting}
					>
						{success ? "已提交" : submitting ? "提交中..." : "提交举报"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
