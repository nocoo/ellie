"use client";

import { contentToText } from "@ellie/shared/content";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { useForumToast } from "@/components/forum/forum-toast";
import { ApiError, apiClient } from "@/lib/api-client";
import { getErrorMessage } from "@/lib/error-messages";
import { mapCreateThreadTypeError } from "@/viewmodels/forum/thread-types";
import { type DraftStatus, useComposerDraft } from "./use-composer-draft";

export interface ThreadSubmitState {
	content: string;
	draftStatus: DraftStatus;
	draftReady: boolean;
	submitting: boolean;
	error: string | null;
	subject: string;
	typeId: number | null;
}

export interface ThreadSubmitCallbacks {
	setContent: (content: string) => void;
	setSubject: (subject: string) => void;
	setTypeId: (typeId: number | null) => void;
	handleSubmit: (html: string) => Promise<void>;
	clearError: () => void;
	reset: () => void;
}

export interface UseThreadSubmitReturn {
	state: ThreadSubmitState;
	actions: ThreadSubmitCallbacks;
	validation: ThreadValidation;
}

export interface UseThreadSubmitOptions {
	forumId: number;
	onSuccess?: () => void;
	minSubjectLength?: number;
	maxSubjectLength?: number;
	minContentLength?: number;
	/**
	 * Whether 主题分类 is required on this forum. When true, the caller
	 * must select a positive `typeId` before `handleSubmit` will attempt
	 * a request — local validation surfaces the picker error and never
	 * round-trips to the Worker. Defaults to `false`.
	 */
	typeIdRequired?: boolean;
}

export interface ThreadValidation {
	subjectError: string | null;
	typeIdError: string | null;
	canSubmit: boolean;
}

interface CreateThreadResponse {
	id: number;
}

export function validateSubject(
	subject: string,
	minLength = 4,
	maxLength = 100,
): { valid: boolean; error?: string } {
	const trimmed = subject.trim();
	if (trimmed.length === 0) {
		return { valid: true };
	}
	if (trimmed.length < minLength) {
		return { valid: false, error: `标题至少需要${minLength}个字符` };
	}
	if (trimmed.length > maxLength) {
		return { valid: false, error: `标题不能超过${maxLength}个字符` };
	}
	return { valid: true };
}

export function validateContent(html: string, minLength = 10): { valid: boolean; error?: string } {
	const strippedContent = contentToText(html);
	if (strippedContent.length < minLength) {
		return { valid: false, error: `内容太短，请输入更多内容（至少${minLength}个字符）` };
	}
	return { valid: true };
}

export function canSubmitThread(
	subject: string,
	submitting: boolean,
	minSubjectLength = 4,
	maxSubjectLength = 100,
	typeIdRequired = false,
	typeId: number | null = null,
): boolean {
	const trimmed = subject.trim();
	const subjectOk =
		trimmed.length >= minSubjectLength && trimmed.length <= maxSubjectLength && !submitting;
	if (!subjectOk) return false;
	if (typeIdRequired && (typeId == null || typeId <= 0)) return false;
	return true;
}

export async function submitThread(
	forumId: number,
	subject: string,
	content: string,
	typeId?: number | null,
): Promise<number | undefined> {
	const body: Record<string, unknown> = {
		forumId,
		subject: subject.trim(),
		content,
	};
	if (typeId != null && typeId > 0) body.typeId = typeId;
	const response = await apiClient.post<CreateThreadResponse>("/api/v1/threads", body);
	return response.data?.id;
}

export function useThreadSubmit({
	forumId,
	onSuccess,
	minSubjectLength = 4,
	maxSubjectLength = 100,
	minContentLength = 10,
	typeIdRequired = false,
}: UseThreadSubmitOptions): UseThreadSubmitReturn {
	const router = useRouter();
	const toast = useForumToast();

	const {
		draft,
		status: draftStatus,
		ready: draftReady,
		update,
		clear,
	} = useComposerDraft(`thread:${forumId}`);
	const { subject, typeId, content } = draft;
	const setSubject = useCallback((subject: string) => update({ subject }), [update]);
	const setTypeId = useCallback((typeId: number | null) => update({ typeId }), [update]);
	const setContent = useCallback((content: string) => update({ content }), [update]);
	const [submitting, setSubmitting] = useState(false);
	const submittingRef = useRef(false);
	const [error, setError] = useState<string | null>(null);

	const subjectValidation = validateSubject(subject, minSubjectLength, maxSubjectLength);
	const subjectError =
		subject.trim().length > 0 && !subjectValidation.valid
			? (subjectValidation.error ?? null)
			: null;
	// Picker is required and nothing selected → surface inline hint
	// immediately (reviewer pin msg fec9f031: required-未选 必须显示 inline
	// 提示而不是只有 submit 后才出现，因为 canSubmit 会先把按钮禁掉).
	// Intentionally NOT routed through `state.error` so the dialog's top
	// red banner doesn't get a permanent occupant.
	const typeIdMissing = typeIdRequired && (typeId == null || typeId <= 0);
	const typeIdError: string | null = typeIdMissing ? TYPE_REQUIRED_ERROR : null;
	const canSubmit = canSubmitThread(
		subject,
		submitting,
		minSubjectLength,
		maxSubjectLength,
		typeIdRequired,
		typeId,
	);

	const clearError = useCallback(() => {
		setError(null);
	}, []);

	const reset = useCallback(() => {
		clear();
		setError(null);
	}, [clear]);

	const handleSubmit = useCallback(
		async (html: string) => {
			if (submittingRef.current) return;
			const subjectResult = validateSubject(subject, minSubjectLength, maxSubjectLength);
			if (!subject.trim() || !subjectResult.valid) {
				const message = `请输入标题（至少${minSubjectLength}个字符）`;
				setError(message);
				toast.error({ title: "请检查标题", description: message });
				return;
			}

			// Required 主题分类 pre-flight — never round-trip to the Worker
			// when we know the picker is unsatisfied (reviewer pin msg
			// 9154cc68: "required 客户端本地阻断且不发请求"). The inline
			// picker hint is already on screen via `typeIdError`; we
			// deliberately do NOT route this through `state.error` so the
			// dialog's top red banner stays empty for clean states.
			if (typeIdRequired && (typeId == null || typeId <= 0)) {
				return;
			}

			const contentResult = validateContent(html, minContentLength);
			if (!contentResult.valid) {
				const message = contentResult.error ?? "内容验证失败";
				setError(message);
				toast.error({ title: "请检查内容", description: message });
				return;
			}

			submittingRef.current = true;
			setSubmitting(true);
			setError(null);

			try {
				const threadId = await submitThread(forumId, subject, html, typeId);

				if (onSuccess) {
					onSuccess();
				}
				reset();
				toast.success("主题已发布");

				if (threadId) {
					router.push(`/threads/${threadId}`);
				} else {
					router.refresh();
				}
			} catch (err) {
				const code = err instanceof ApiError ? err.code : undefined;
				// Prefer thread-types friendly mapping; if the server message
				// doesn't look like a typeId problem, fall back to the
				// generic code-keyed copy. We do NOT invent a fake code here
				// (reviewer pin msg 6717fc27 #5).
				const typeMessage = mapCreateThreadTypeError(err);
				const message = typeMessage ?? getErrorMessage(code, "createThread");
				setError(message);
				toast.error({ title: "发帖失败", description: message });
			} finally {
				submittingRef.current = false;
				setSubmitting(false);
			}
		},
		[
			forumId,
			subject,
			typeId,
			typeIdRequired,
			minSubjectLength,
			maxSubjectLength,
			minContentLength,
			onSuccess,
			reset,
			router,
			toast,
		],
	);

	return {
		state: {
			content,
			draftStatus,
			draftReady,
			submitting,
			error,
			subject,
			typeId,
		},
		actions: {
			setContent,
			setSubject,
			setTypeId,
			handleSubmit,
			clearError,
			reset,
		},
		validation: {
			subjectError,
			typeIdError,
			canSubmit,
		},
	};
}

const TYPE_REQUIRED_ERROR = "请选择主题分类";
