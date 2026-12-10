"use client";

import { useCallback, useEffect, useState } from "react";
import { extractErrorMessage } from "@/lib/admin-error";
import { fetchPosts, type Post } from "@/viewmodels/admin/posts";
import { fetchThread, fetchThreads, type Thread } from "@/viewmodels/admin/threads";
import { fetchUser, type User } from "@/viewmodels/admin/users";

export interface PaginationInfo {
	page: number;
	pages: number;
	total: number;
	limit: number;
}

export interface UserDetailState {
	user: User | null;
	loading: boolean;
	error: string | null;

	threads: Thread[];
	threadsPagination: PaginationInfo;
	threadsLoading: boolean;
	threadsError: string | null;

	posts: UserDetailPost[];
	postsPagination: PaginationInfo;
	postsLoading: boolean;
	postsError: string | null;
}

export interface UserDetailActions {
	reloadUser: () => Promise<void>;
	setThreadsPage: (page: number) => void;
	setPostsPage: (page: number) => void;
}

export interface UseUserDetailReturn {
	state: UserDetailState;
	actions: UserDetailActions;
}

export interface UseUserDetailOptions {
	userId: number;
	pageSize?: number;
}

export interface UserDetailPost extends Post {
	threadSubject?: string;
}

export function enrichPostsWithThreadSubjects(
	posts: Post[],
	subjectsByThreadId: Map<number, string>,
): UserDetailPost[] {
	return posts.map((p) => {
		const subject = subjectsByThreadId.get(p.threadId);
		return subject !== undefined ? { ...p, threadSubject: subject } : p;
	});
}

const DEFAULT_PAGINATION: PaginationInfo = { page: 1, pages: 0, total: 0, limit: 20 };

export function useUserDetail({
	userId,
	pageSize = 20,
}: UseUserDetailOptions): UseUserDetailReturn {
	const [user, setUser] = useState<User | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const [threads, setThreads] = useState<Thread[]>([]);
	const [threadsPagination, setThreadsPagination] = useState<PaginationInfo>({
		...DEFAULT_PAGINATION,
		limit: pageSize,
	});
	const [threadsLoading, setThreadsLoading] = useState(true);
	const [threadsError, setThreadsError] = useState<string | null>(null);
	const [threadsPage, setThreadsPageState] = useState(1);

	const [posts, setPosts] = useState<UserDetailPost[]>([]);
	const [postsPagination, setPostsPagination] = useState<PaginationInfo>({
		...DEFAULT_PAGINATION,
		limit: pageSize,
	});
	const [postsLoading, setPostsLoading] = useState(true);
	const [postsError, setPostsError] = useState<string | null>(null);
	const [postsPage, setPostsPageState] = useState(1);

	const reloadUser = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const u = await fetchUser(userId);
			setUser(u);
		} catch (err) {
			setUser(null);
			setError(extractErrorMessage(err, "加载用户失败"));
		} finally {
			setLoading(false);
		}
	}, [userId]);

	useEffect(() => {
		reloadUser();
	}, [reloadUser]);

	useEffect(() => {
		let cancelled = false;
		setThreadsLoading(true);
		setThreadsError(null);
		fetchThreads({ authorId: userId, page: threadsPage, limit: pageSize })
			.then((res) => {
				if (cancelled) return;
				setThreads(res.data);
				setThreadsPagination({
					page: res.meta.page,
					pages: res.meta.pages,
					total: res.meta.total,
					limit: res.meta.limit,
				});
			})
			.catch((err) => {
				if (cancelled) return;
				setThreads([]);
				setThreadsError(extractErrorMessage(err, "加载主题失败"));
			})
			.finally(() => {
				if (cancelled) return;
				setThreadsLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [userId, threadsPage, pageSize]);

	const setThreadsPage = useCallback((page: number) => {
		setThreadsPageState(page);
	}, []);

	useEffect(() => {
		let cancelled = false;
		setPostsLoading(true);
		setPostsError(null);
		fetchPosts({ authorId: userId, page: postsPage, limit: pageSize })
			.then(async (res) => {
				if (cancelled) return;
				// Show the raw posts immediately, then enrich with thread
				// subjects in a second pass. Each fetchThread is independent —
				// one failure must not blank other rows or the whole list.
				setPosts(res.data);
				setPostsPagination({
					page: res.meta.page,
					pages: res.meta.pages,
					total: res.meta.total,
					limit: res.meta.limit,
				});

				const uniqueThreadIds = Array.from(new Set(res.data.map((p) => p.threadId)));
				if (uniqueThreadIds.length === 0) return;
				const subjectPairs = await Promise.all(
					uniqueThreadIds.map((id) =>
						fetchThread(id)
							.then((t) => [id, t.subject] as const)
							.catch(() => null),
					),
				);
				if (cancelled) return;
				const subjectsByThreadId = new Map<number, string>();
				for (const pair of subjectPairs) {
					if (pair) subjectsByThreadId.set(pair[0], pair[1]);
				}
				setPosts((prev) => enrichPostsWithThreadSubjects(prev, subjectsByThreadId));
			})
			.catch((err) => {
				if (cancelled) return;
				setPosts([]);
				setPostsError(extractErrorMessage(err, "加载帖子失败"));
			})
			.finally(() => {
				if (cancelled) return;
				setPostsLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [userId, postsPage, pageSize]);

	const setPostsPage = useCallback((page: number) => {
		setPostsPageState(page);
	}, []);

	return {
		state: {
			user,
			loading,
			error,
			threads,
			threadsPagination,
			threadsLoading,
			threadsError,
			posts,
			postsPagination,
			postsLoading,
			postsError,
		},
		actions: {
			reloadUser,
			setThreadsPage,
			setPostsPage,
		},
	};
}
