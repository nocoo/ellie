import "server-only";

import type { BreadcrumbItem } from "@ellie/shared";
import {
	canEditThreadSubject,
	canManageThread,
	canModerate,
	canMoveThread,
	type Thread,
	type User,
	type UserRole,
} from "@ellie/types";
import { headers } from "next/headers";
import { publicUserToUser } from "@/lib/forum-api";
import { buildThreadBreadcrumbsFromAncestors } from "@/lib/forum-breadcrumbs";
import { getCachedThreadContext, recordThreadView } from "@/lib/forum-cache";
import type { ForumContext } from "@/lib/forum-data";
import { fetchPublicSettings, getStr } from "./settings.server";
import {
	type EnrichedPost,
	enrichPosts,
	groupAttachmentsByPostId,
	groupCommentsByPostId,
} from "./thread-detail";

export interface ThreadDetailPageData {
	thread: Thread | null;
	forum: ForumContext | null;
	posts: EnrichedPost[];
	nextCursor: string | null;
	prevCursor: string | null;
	total: number;
	breadcrumbs: BreadcrumbItem[];
	canModerateForum: boolean;
	canManageThread: boolean;
	canMoveThread: boolean;
	canDeleteThread: boolean;
	canEditSubject: boolean;
	currentUser: User | null;
}

/**
 * Identifiable prefetches must not count (doc/29): the router prefetch
 * header plus standard purpose / sec-purpose hints. A full page request
 * counts exactly once via the request-scoped `recordThreadView`.
 */
async function isPrefetchRender(): Promise<boolean> {
	const headerList = await headers();
	if (headerList.get("x-ellie-prefetch") === "1") return true;
	return [headerList.get("purpose"), headerList.get("sec-purpose")].some((purpose) =>
		purpose
			?.toLowerCase()
			.split(/[\s,;]+/)
			.includes("prefetch"),
	);
}

export async function loadThreadDetail(params: {
	threadId: number;
}): Promise<ThreadDetailPageData> {
	const [context, settings] = await Promise.all([getCachedThreadContext(), fetchPublicSettings()]);
	const { thread, user: sessionUser, display } = context;
	if (thread.id !== params.threadId) throw new Error("Thread context mismatch");
	const { forum, ancestors } = display;

	let currentUser: User | null = null;
	if (sessionUser) {
		currentUser = {
			id: sessionUser.id,
			username: sessionUser.username,
			role: sessionUser.role as UserRole,
			email: sessionUser.email,
			avatarPath: sessionUser.avatarPath,
			status: sessionUser.status,
			regDate: 0,
			lastLogin: 0,
			threads: 0,
			posts: 0,
			credits: sessionUser.credits,
			coins: sessionUser.coins,
			signature: "",
			groupTitle: sessionUser.groupTitle,
			groupStars: 0,
			groupColor: "",
			customTitle: "",
			digestPosts: 0,
			olTime: 0,
			lastActivity: 0,
			emailVerifiedAt: sessionUser.emailVerifiedAt,
			emailNormalized: "",
			emailChangedAt: sessionUser.emailChangedAt,
			gender: 0,
			birthYear: 0,
			birthMonth: 0,
			birthDay: 0,
			resideProvince: "",
			resideCity: "",
			graduateSchool: "",
			bio: "",
			interest: "",
			qq: "",
			site: "",
			campus: "",
			checkin: null,
			purgedAt: 0,
			purgedBy: 0,
		};
	}

	const canModerateForum = forum ? canModerate(currentUser, forum) : false;
	const canManage = forum ? canManageThread(currentUser, forum) : false;
	const canMove = canMoveThread(currentUser);
	const canDelete = canMove;
	const canEditSubject = forum
		? canEditThreadSubject(
				currentUser,
				{ id: thread.id, authorId: thread.authorId, closed: thread.closed },
				forum,
			)
		: false;

	const authorMap = new Map(display.authors.map((author) => [author.id, publicUserToUser(author)]));

	const attachmentMap = groupAttachmentsByPostId(display.attachments);
	const commentMap = context.comments === null ? null : groupCommentsByPostId(context.comments);
	const posts = enrichPosts(
		display.posts,
		authorMap,
		attachmentMap,
		commentMap,
		currentUser,
		forum ?? { moderators: "" },
		context.commentError ?? null,
	);

	const homeLabel = getStr(settings, "general.site.home_label", "同济网论坛");
	const breadcrumbs = buildThreadBreadcrumbsFromAncestors(
		ancestors,
		thread.forumId,
		forum?.name ?? "版块",
		thread.subject,
		homeLabel,
	);

	// Successful page boundary (doc/29): thread, posts, context, attachments
	// and authors all resolved. Count exactly one view per request — the
	// runtime buffers the increment and the UI shows this request's returned
	// base + 1. Identifiable prefetches and pending-review reads (sticky < 0)
	// do not count.
	const counted = thread.sticky >= 0 && !(await isPrefetchRender());
	if (counted) {
		recordThreadView(thread.id);
	}
	const displayThread = counted ? { ...thread, views: thread.views + 1 } : thread;

	return {
		thread: displayThread,
		forum,
		posts,
		nextCursor: context.nextCursor,
		prevCursor: null,
		total: displayThread.replies,
		breadcrumbs,
		canModerateForum,
		canManageThread: canManage,
		canMoveThread: canMove,
		canDeleteThread: canDelete,
		canEditSubject,
		currentUser,
	};
}
