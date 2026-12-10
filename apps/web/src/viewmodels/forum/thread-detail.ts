// viewmodels/forum/thread-detail.ts — Thread detail ViewModel
// Ref: 04d §主题详情 — enriched posts, attachment grouping, permissions

import { renderContent } from "@ellie/shared/content";
import type { User } from "@ellie/types";
import {
	type Attachment,
	canDeletePost,
	canEditPost,
	type decodeHighlight,
	type getThreadBadges,
	type Post,
	type PostComment,
	type Thread,
} from "@ellie/types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface EnrichedPost extends Post {
	author: User | null;
	attachments: Attachment[];
	/** Fresh comments returned with the thread context. Null means a load failure. */
	comments: PostComment[] | null;
	commentLoadError?: "load_failed" | "too_large" | null;
	canDelete: boolean;
	canEdit: boolean;
}

export interface ThreadDetailData {
	thread: Thread;
	badges: ReturnType<typeof getThreadBadges>;
	highlight: ReturnType<typeof decodeHighlight>;
	posts: EnrichedPost[];
	nextCursor: string | null;
	prevCursor: string | null;
	total: number;
	canReply: boolean;
	canModerateForum: boolean;
	/** Can manage thread (sticky/highlight/digest/close) */
	canManageThread: boolean;
	/** Can move thread to another forum (SuperMod/Admin only) */
	canMoveThread: boolean;
	/** Can delete thread (SuperMod/Admin only in UI) */
	canDeleteThread: boolean;
	/** Can edit thread subject (author on open thread, or moderator/admin) */
	canEditSubject: boolean;
}

/** Group attachments by their postId. */
export function groupAttachmentsByPostId(attachments: Attachment[]): Map<number, Attachment[]> {
	const map = new Map<number, Attachment[]>();
	for (const att of attachments) {
		const list = map.get(att.postId) ?? [];
		list.push(att);
		map.set(att.postId, list);
	}
	return map;
}

/** Group comments by their postId. */
export function groupCommentsByPostId(comments: PostComment[]): Map<number, PostComment[]> {
	const map = new Map<number, PostComment[]>();
	for (const comment of comments) {
		const list = map.get(comment.postId) ?? [];
		list.push(comment);
		map.set(comment.postId, list);
	}
	return map;
}

/** Enrich posts with author info, attachments, comments, and permission flags. */
export function enrichPosts(
	posts: Post[],
	authorMap: Map<number, User>,
	attachmentMap: Map<number, Attachment[]>,
	commentMap: Map<number, PostComment[]> | null,
	currentUser: User | null,
	forum: { moderators: string },
	commentLoadError: "load_failed" | "too_large" | null = null,
): EnrichedPost[] {
	return posts.map((post) => {
		const author = authorMap.get(post.authorId) ?? null;
		const comments = commentMap === null ? null : (commentMap.get(post.id) ?? []);
		return {
			...post,
			content: renderContent(post.content),
			author: author ? { ...author, signature: renderContent(author.signature ?? "") } : null,
			attachments: attachmentMap.get(post.id) ?? [],
			comments,
			commentLoadError,
			canDelete: canDeletePost(currentUser, post, forum),
			canEdit: canEditPost(currentUser, post, forum),
		};
	});
}

/** Get the floor number display text. */
export function floorLabel(position: number, isFirst: boolean): string {
	if (isFirst) return "楼主";
	return `${position} 楼`;
}

/** Format file size for display. */
export function formatFileSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Re-export shared date formatters used by thread-detail views
export { formatDate, formatDateTime } from "@/viewmodels/shared/formatting";
