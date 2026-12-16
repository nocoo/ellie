"use client";

import { isImeComposing } from "@ellie/shared";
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
import { Input } from "@nocoo/basalt/components/input";
import { Pencil, Save } from "@nocoo/basalt/icons";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api-client";
import { editThreadSubject } from "@/lib/moderation-api";
import { useForumToast } from "./forum-toast";

const SUBJECT_MAX = 200;

interface ThreadTitleEditDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	threadId: number;
	currentSubject: string;
}

export function ThreadTitleEditDialog({
	open,
	onOpenChange,
	threadId,
	currentSubject,
}: ThreadTitleEditDialogProps) {
	const router = useRouter();
	const toast = useForumToast();
	const [value, setValue] = useState(currentSubject);
	const [submitting, setSubmitting] = useState(false);
	const submittingRef = useRef(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (open) {
			setValue(currentSubject);
			setError(null);
		}
	}, [open, currentSubject]);

	const trimmed = value.trim();
	const tooLong = trimmed.length > SUBJECT_MAX;
	const empty = trimmed.length === 0;
	const unchanged = trimmed === currentSubject.trim();
	const canSubmit = !submitting && !empty && !tooLong && !unchanged;

	const handleSubmit = useCallback(async () => {
		if (!canSubmit || submittingRef.current) return;
		submittingRef.current = true;
		setSubmitting(true);
		setError(null);
		try {
			await editThreadSubject(threadId, trimmed);
			onOpenChange(false);
			toast.success("主题标题已更新");
			router.refresh();
		} catch (err) {
			const message = err instanceof ApiError ? err.message : "保存失败，请稍后重试";
			setError(message);
			toast.error({ title: "保存失败", description: message });
		} finally {
			submittingRef.current = false;
			setSubmitting(false);
		}
	}, [canSubmit, threadId, trimmed, onOpenChange, router, toast]);

	return (
		<Dialog open={open} onOpenChange={(next) => !submittingRef.current && onOpenChange(next)}>
			<DialogContent className="sm:max-w-2xl">
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2">
						<Pencil className="h-4 w-4 text-basalt-primary" />
						编辑主题标题
					</DialogTitle>
					<DialogDescription>标题长度 1–{SUBJECT_MAX} 字符；保存后会立即生效。</DialogDescription>
				</DialogHeader>

				<div className="flex flex-col gap-2">
					<Input
						aria-label="主题标题"
						className="h-11"
						value={value}
						onChange={(e) => setValue(e.target.value)}
						maxLength={SUBJECT_MAX + 50}
						aria-invalid={tooLong || (value !== "" && empty)}
						placeholder="输入新的主题标题"
						disabled={submitting}
						onKeyDown={(e) => {
							if (e.key === "Enter" && !e.shiftKey && !isImeComposing(e.nativeEvent)) {
								e.preventDefault();
								handleSubmit();
							}
						}}
						autoFocus
					/>
					<div className="flex items-center justify-between text-xs text-basalt-muted-foreground">
						<span aria-live="polite">
							{tooLong
								? `已超出 ${SUBJECT_MAX} 字符上限`
								: empty
									? "标题不能为空"
									: unchanged
										? "标题未发生变化"
										: ""}
						</span>
						<span>
							{trimmed.length}/{SUBJECT_MAX}
						</span>
					</div>
					{error && (
						<p className="rounded-md bg-basalt-destructive/10 px-3 py-2 text-xs text-basalt-destructive">
							{error}
						</p>
					)}
				</div>

				<DialogFooter>
					<DialogClose asChild>
						<Button variant="outline" disabled={submitting}>
							取消
						</Button>
					</DialogClose>
					<Button onClick={handleSubmit} disabled={!canSubmit}>
						<Save className="h-4 w-4" />
						{submitting ? "保存中..." : "保存"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
