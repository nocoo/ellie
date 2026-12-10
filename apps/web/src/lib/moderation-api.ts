import { apiClient } from "./api-client";

export type StickyLevel = "none" | "forum" | "global";

export interface HighlightOptions {
	color: string | null;
	bold?: boolean;
	italic?: boolean;
	underline?: boolean;
}

export interface EditThreadSubjectResponse {
	id: number;
	updated: boolean;
}

export interface RecommendToggleResponse {
	forumId: number;
	threadId: number;
	recommended: boolean;
}

export const setThreadSticky = async (threadId: number, level: StickyLevel): Promise<void> => {
	await apiClient.patch(`/api/v1/moderation/threads/${threadId}/sticky`, { level });
};

export const setThreadDigest = async (threadId: number, level: number): Promise<void> => {
	await apiClient.patch(`/api/v1/moderation/threads/${threadId}/digest`, { level });
};

export const setThreadClosed = async (threadId: number, closed: boolean): Promise<void> => {
	await apiClient.patch(`/api/v1/moderation/threads/${threadId}/close`, { closed });
};

export const moveThread = async (threadId: number, targetForumId: number): Promise<void> => {
	await apiClient.patch(`/api/v1/moderation/threads/${threadId}/move`, { targetForumId });
};

export const setThreadHighlight = async (
	threadId: number,
	options: HighlightOptions,
): Promise<void> => {
	await apiClient.patch(`/api/v1/moderation/threads/${threadId}/highlight`, options);
};

export const deleteThread = async (threadId: number): Promise<void> => {
	await apiClient.delete(`/api/v1/moderation/threads/${threadId}`);
};

export const editThreadSubject = async (
	threadId: number,
	subject: string,
): Promise<EditThreadSubjectResponse> =>
	(await apiClient.patch<EditThreadSubjectResponse>(`/api/v1/threads/${threadId}`, { subject }))
		.data;

export const recommendThread = async (threadId: number): Promise<RecommendToggleResponse> =>
	(
		await apiClient.post<RecommendToggleResponse>(
			`/api/v1/moderation/threads/${threadId}/recommend`,
			undefined,
		)
	).data;

export const unrecommendThread = async (threadId: number): Promise<RecommendToggleResponse> =>
	(
		await apiClient.delete<RecommendToggleResponse>(
			`/api/v1/moderation/threads/${threadId}/recommend`,
		)
	).data;

export const deletePost = async (postId: number): Promise<void> => {
	await apiClient.delete(`/api/v1/moderation/posts/${postId}`);
};

export const editPost = async (postId: number, content: string): Promise<void> => {
	await apiClient.patch(`/api/v1/moderation/posts/${postId}`, { content });
};

export const deleteMyPost = async (postId: number): Promise<void> => {
	await apiClient.delete(`/api/v1/me/posts/${postId}`);
};

export const deleteMyThread = async (threadId: number): Promise<void> => {
	await apiClient.delete(`/api/v1/me/threads/${threadId}`);
};

export const editMyPost = async (postId: number, content: string): Promise<void> => {
	await apiClient.patch(`/api/v1/me/posts/${postId}`, { content });
};
