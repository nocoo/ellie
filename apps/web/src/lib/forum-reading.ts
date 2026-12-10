import {
	canViewForumVisibility,
	type Forum,
	type ForumSummaryGate,
	type ForumSummaryTopic,
	type ForumVisibility,
	type ReadingBucket,
	UserRole,
} from "@ellie/types";

export function visibilityContextForBucket(bucket: ReadingBucket) {
	switch (bucket) {
		case "anon":
			return { isLoggedIn: false, role: UserRole.User };
		case "member":
			return { isLoggedIn: true, role: UserRole.User };
		case "staff":
			return { isLoggedIn: true, role: UserRole.Mod };
		case "admin":
			return { isLoggedIn: true, role: UserRole.Admin };
	}
}

export function bucketAllowsVisibility(
	bucket: ReadingBucket,
	visibility: ForumVisibility,
): boolean {
	return canViewForumVisibility(visibility, visibilityContextForBucket(bucket));
}

export function summaryCandidatePasses(
	gate: ForumSummaryGate,
	summary: ForumSummaryTopic,
): boolean {
	if (gate.topicId !== summary.topicId) return false;
	if (gate.forumId !== summary.forumId) return false;
	if (gate.forumStatus !== 1) return false;
	if (gate.sticky < 0) return false;
	if (gate.anonymousAuthor !== 0) return false;
	return gate.authorId === summary.authorId;
}

const EMPTY_TOPIC_LINE: Pick<
	Forum,
	| "lastThreadId"
	| "lastPostAt"
	| "lastPoster"
	| "lastPosterId"
	| "lastPosterAvatarPath"
	| "lastThreadSubject"
> = {
	lastThreadId: 0,
	lastPostAt: 0,
	lastPoster: "",
	lastPosterId: 0,
	lastPosterAvatarPath: "",
	lastThreadSubject: "",
};

export interface ResolvedForumDisplay {
	forum: Forum;
	topicHidden: boolean;
}

export function composeForumDisplay(args: {
	structure: Forum;
	summary: ForumSummaryTopic | undefined;
	gate: ForumSummaryGate | undefined;
	bucket: ReadingBucket;
}): ResolvedForumDisplay {
	const { structure, summary, gate, bucket } = args;
	if (!summary || summary.forumId !== structure.id) {
		return {
			forum: { ...structure, threads: 0, posts: 0, todayThreads: 0, ...EMPTY_TOPIC_LINE },
			topicHidden: false,
		};
	}
	const numeric = {
		threads: summary.threads,
		posts: summary.posts,
		todayThreads: summary.todayThreads,
	};
	if (summary.topicId === 0) {
		return {
			forum: { ...structure, ...numeric, ...EMPTY_TOPIC_LINE },
			topicHidden: false,
		};
	}
	if (!gate || !summaryCandidatePasses(gate, summary)) {
		return {
			forum: { ...structure, ...numeric, ...EMPTY_TOPIC_LINE },
			topicHidden: true,
		};
	}
	if (!bucketAllowsVisibility(bucket, gate.visibility)) {
		return {
			forum: { ...structure, ...numeric, ...EMPTY_TOPIC_LINE },
			topicHidden: true,
		};
	}
	return {
		forum: {
			...structure,
			...numeric,
			lastThreadId: summary.topicId,
			lastThreadSubject: summary.topicSubject,
			lastPostAt: summary.topicCreatedAt,
			lastPoster: summary.authorName,
			lastPosterId: summary.authorId,
			lastPosterAvatarPath: summary.authorAvatarPath,
		},
		topicHidden: false,
	};
}

export function gateTopicIds(topicIds: number[]): number[] {
	const seen = new Set<number>();
	const ids: number[] = [];
	for (const id of topicIds) {
		if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) continue;
		seen.add(id);
		ids.push(id);
	}
	return ids;
}
