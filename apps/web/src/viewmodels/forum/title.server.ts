import "server-only";

import type { PublicUser } from "@ellie/types";
import { forumApi } from "@/lib/forum-api";
import { getCachedForumListContext, getCachedThreadContext } from "@/lib/forum-cache";

export async function getThreadTitle(threadId: number): Promise<string> {
	const { thread } = await getCachedThreadContext();
	return thread.id === threadId ? thread.subject : "主题";
}

export async function getUserTitle(userId: number): Promise<string> {
	const { data: user } = await forumApi.get<PublicUser>(`/api/v1/users/${userId}`);
	return user.username;
}

export async function getForumTitle(forumId: number): Promise<string> {
	const { display, forumId: currentForumId } = await getCachedForumListContext();
	if (currentForumId !== forumId) return `版块 ${forumId}`;
	const forums = display.forums;
	const forum = forums.find((f) => f.id === forumId);
	return forum?.name ?? `版块 ${forumId}`;
}
