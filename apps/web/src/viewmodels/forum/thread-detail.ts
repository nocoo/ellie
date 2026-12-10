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

export interface EnrichedPost extends Post {
	author: User | null;
	attachments: Attachment[];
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
	canManageThread: boolean;
	canMoveThread: boolean;
	canDeleteThread: boolean;
	canEditSubject: boolean;
}

export function groupAttachmentsByPostId(attachments: Attachment[]): Map<number, Attachment[]> {
	const map = new Map<number, Attachment[]>();
	for (const att of attachments) {
		const list = map.get(att.postId) ?? [];
		list.push(att);
		map.set(att.postId, list);
	}
	return map;
}

export function groupCommentsByPostId(comments: PostComment[]): Map<number, PostComment[]> {
	const map = new Map<number, PostComment[]>();
	for (const comment of comments) {
		const list = map.get(comment.postId) ?? [];
		list.push(comment);
		map.set(comment.postId, list);
	}
	return map;
}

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

export function floorLabel(position: number, isFirst: boolean): string {
	if (isFirst) return "楼主";
	return `${position} 楼`;
}

export function formatFileSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export { formatDate, formatDateTime } from "@ellie/shared";
