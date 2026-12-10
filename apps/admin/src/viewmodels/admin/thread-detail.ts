import type { PaginatedResponse, PaginationMeta } from "@/lib/api-client";
import { fetchPosts, type Post } from "./posts";
import { fetchThread, type Thread } from "./threads";
import { fetchUsersByIds, type User } from "./users";

export interface EnrichedPost extends Post {
	author: User | null;
}

export interface ThreadDetailData {
	thread: Thread;
	posts: EnrichedPost[];
	pagination: PaginationMeta;
}

export function enrichPosts(posts: Post[], authors: User[]): EnrichedPost[] {
	const authorMap = new Map(authors.map((u) => [u.id, u]));
	return posts.map((post) => ({
		...post,
		author: authorMap.get(post.authorId) ?? null,
	}));
}

export function uniqueAuthorIds(posts: Post[]): number[] {
	return [...new Set(posts.map((p) => p.authorId))];
}

export async function fetchThreadPosts(
	threadId: number,
	page = 1,
	limit = 20,
): Promise<PaginatedResponse<Post>> {
	return fetchPosts({
		threadId,
		page,
		limit,
		sort: "position_asc",
	});
}

export async function loadThreadDetail(
	threadId: number,
	page = 1,
	limit = 20,
): Promise<ThreadDetailData> {
	const [thread, postsResponse] = await Promise.all([
		fetchThread(threadId),
		fetchThreadPosts(threadId, page, limit),
	]);

	const authorIds = uniqueAuthorIds(postsResponse.data);
	const authors = await fetchUsersByIds(authorIds);
	const posts = enrichPosts(postsResponse.data, authors);

	return {
		thread,
		posts,
		pagination: {
			total: postsResponse.meta.total,
			page: postsResponse.meta.page,
			limit: postsResponse.meta.limit,
			pages: postsResponse.meta.pages,
		},
	};
}
