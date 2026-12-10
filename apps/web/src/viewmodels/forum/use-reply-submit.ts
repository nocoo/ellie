"use client";

import { contentToText, escapeHtml } from "@ellie/shared/content";
import type { Post } from "@ellie/types";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { useForumToast } from "@/components/forum/forum-toast";
import { ApiError, apiClient } from "@/lib/api-client";
import { getErrorMessage } from "@/lib/error-messages";
import { type DraftStatus, useComposerDraft } from "./use-composer-draft";

export interface ReplySubmitState {
	content: string;
	draftStatus: DraftStatus;
	draftReady: boolean;
	submitting: boolean;
	error: string | null;
}

export interface ReplySubmitCallbacks {
	setContent: (content: string) => void;
	handleSubmit: (html: string) => Promise<void>;
	clearError: () => void;
}

export interface UseReplySubmitReturn {
	state: ReplySubmitState;
	actions: ReplySubmitCallbacks;
}

export interface UseReplySubmitOptions {
	threadId: number;
	onClose?: () => void;
	quotedContent?: string;
	quotedAuthor?: string;
	quotedTime?: string;
	minContentLength?: number;
}

export interface ContentValidationResult {
	valid: boolean;
	error?: string;
}

export function validateReplyContent(html: string, minLength = 2): ContentValidationResult {
	const strippedContent = contentToText(html);
	if (strippedContent.length < minLength) {
		return { valid: false, error: "内容太短，请输入更多内容" };
	}
	return { valid: true };
}

/**
 * Build quoted content HTML for reply.
 * Pure function for generating quote blocks.
 * Uses div.quote structure matching Discuz migration format.
 *
 * @param quotedContent - The content being quoted
 * @param quotedAuthor - Author name
 * @param quotedTime - Optional post time (formatted string)
 */
export function buildQuotedContent(
	quotedContent: string | undefined,
	quotedAuthor: string | undefined,
	quotedTime?: string,
): string {
	if (!quotedContent || !quotedAuthor) {
		return "";
	}
	const timeStr = quotedTime ? ` 发表于 ${escapeHtml(quotedTime)}` : "";
	return `<div class="quote"><span class="quote-header"><strong>${escapeHtml(quotedAuthor)}</strong>${timeStr}</span><blockquote>${escapeHtml(quotedContent)}</blockquote></div><p></p>`;
}

export async function submitReply(threadId: number, content: string): Promise<Post> {
	const res = await apiClient.post<Post>("/api/v1/posts", {
		threadId,
		content,
	});
	return res.data;
}

export function useReplySubmit({
	threadId,
	onClose,
	quotedContent,
	quotedAuthor,
	quotedTime,
	minContentLength = 2,
}: UseReplySubmitOptions): UseReplySubmitReturn {
	const router = useRouter();
	const toast = useForumToast();
	const {
		draft,
		status: draftStatus,
		ready: draftReady,
		update,
		clear,
	} = useComposerDraft(
		`reply:${threadId}:${JSON.stringify([quotedAuthor, quotedTime, quotedContent])}`,
	);
	const setContent = useCallback((content: string) => update({ content }), [update]);

	const [submitting, setSubmitting] = useState(false);
	const submittingRef = useRef(false);
	const [error, setError] = useState<string | null>(null);

	const clearError = useCallback(() => {
		setError(null);
	}, []);

	const handleSubmit = useCallback(
		async (html: string) => {
			if (submittingRef.current) return;
			const validation = validateReplyContent(html, minContentLength);
			if (!validation.valid) {
				const message = validation.error ?? "内容验证失败";
				setError(message);
				toast.error({ title: "请检查内容", description: message });
				return;
			}

			submittingRef.current = true;
			setSubmitting(true);
			setError(null);

			try {
				const quoteHtml = buildQuotedContent(quotedContent, quotedAuthor, quotedTime);
				const finalContent = quoteHtml ? quoteHtml + html : html;
				const post = await submitReply(threadId, finalContent);
				clear();
				onClose?.();
				toast.success("回复已发布");
				router.push(`/threads/${threadId}?last=1#post-${post.id}`);
				router.refresh();
			} catch (err) {
				const code = err instanceof ApiError ? err.code : undefined;
				const message = getErrorMessage(code, "reply");
				setError(message);
				toast.error({ title: "回复失败", description: message });
			} finally {
				submittingRef.current = false;
				setSubmitting(false);
			}
		},
		[
			threadId,
			minContentLength,
			quotedContent,
			quotedAuthor,
			quotedTime,
			onClose,
			router,
			toast,
			clear,
		],
	);

	return {
		state: {
			content: draft.content,
			draftStatus,
			draftReady,
			submitting,
			error,
		},
		actions: {
			setContent,
			handleSubmit,
			clearError,
		},
	};
}
