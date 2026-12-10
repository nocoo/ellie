import type { Forum, ForumSummaryGate, ForumSummaryTopic } from "@ellie/types";
import { describe, expect, it } from "vitest";
import {
	bucketAllowsVisibility,
	composeForumDisplay,
	gateTopicIds,
	summaryCandidatePasses,
} from "@/lib/forum-reading";

function makeSummary(overrides: Partial<ForumSummaryTopic> = {}): ForumSummaryTopic {
	return {
		forumId: 7,
		threads: 12,
		posts: 34,
		todayThreads: 2,
		topicId: 99,
		topicSubject: "Hello",
		topicCreatedAt: 1_700_000_000,
		authorId: 5,
		authorName: "alice",
		authorAvatarPath: "avatars/a.jpg",
		...overrides,
	};
}

function makeGate(overrides: Partial<ForumSummaryGate> = {}): ForumSummaryGate {
	return {
		topicId: 99,
		forumId: 7,
		forumStatus: 1,
		visibility: "public",
		sticky: 0,
		anonymousAuthor: 0,
		authorId: 5,
		...overrides,
	};
}

function makeStructure(overrides: Partial<Forum> = {}): Forum {
	return {
		id: 7,
		parentId: 0,
		name: "Forum",
		description: "",
		announcement: "",
		icon: "",
		displayOrder: 0,
		threads: 0,
		posts: 0,
		status: 1,
		visibility: "public",
		type: "forum",
		moderators: "",
		moderatorList: [],
		todayThreads: 0,
		lastThreadId: 0,
		lastPostAt: 0,
		lastPoster: "",
		lastPosterId: 0,
		lastPosterAvatarPath: "",
		lastThreadSubject: "",
		...overrides,
	};
}

describe("summaryCandidatePasses", () => {
	it("requires exact topicId/forumId/authorId equality and forumStatus 1", () => {
		const summary = makeSummary();
		expect(summaryCandidatePasses(makeGate(), summary)).toBe(true);
		expect(summaryCandidatePasses(makeGate({ topicId: 98 }), summary)).toBe(false);
		expect(summaryCandidatePasses(makeGate({ forumId: 8 }), summary)).toBe(false);
		expect(summaryCandidatePasses(makeGate({ authorId: 6 }), summary)).toBe(false);
		expect(summaryCandidatePasses(makeGate({ forumStatus: 0 }), summary)).toBe(false);
		expect(summaryCandidatePasses(makeGate({ forumStatus: 3 }), summary)).toBe(false);
	});

	it("fails moderated-hidden and anonymized candidates", () => {
		const summary = makeSummary();
		expect(summaryCandidatePasses(makeGate({ sticky: -2 }), summary)).toBe(false);
		expect(summaryCandidatePasses(makeGate({ anonymousAuthor: 1 }), summary)).toBe(false);
	});
});

describe("bucketAllowsVisibility", () => {
	it("maps buckets through the authoritative canViewForum helper", () => {
		expect(bucketAllowsVisibility("anon", "public")).toBe(true);
		expect(bucketAllowsVisibility("anon", "members")).toBe(false);
		expect(bucketAllowsVisibility("member", "members")).toBe(true);
		expect(bucketAllowsVisibility("member", "staff")).toBe(false);
		expect(bucketAllowsVisibility("staff", "staff")).toBe(true);
		expect(bucketAllowsVisibility("staff", "admin")).toBe(false);
		expect(bucketAllowsVisibility("admin", "admin")).toBe(true);
	});
});

describe("composeForumDisplay", () => {
	it("returns zeroed forum when summary is missing or mismatched", () => {
		const result = composeForumDisplay({
			structure: makeStructure(),
			summary: undefined,
			gate: undefined,
			bucket: "anon",
		});
		expect(result.forum.threads).toBe(0);
		expect(result.topicHidden).toBe(false);
	});

	it("keeps numeric summary and hides only the topic line when topicId is 0", () => {
		const result = composeForumDisplay({
			structure: makeStructure(),
			summary: makeSummary({ topicId: 0, topicSubject: "", authorId: 0 }),
			gate: undefined,
			bucket: "anon",
		});
		expect(result.forum.threads).toBe(12);
		expect(result.forum.posts).toBe(34);
		expect(result.forum.todayThreads).toBe(2);
		expect(result.forum.lastThreadId).toBe(0);
		expect(result.forum.lastThreadSubject).toBe("");
		expect(result.topicHidden).toBe(false);
	});

	it("carries the topic author and creation time on lastThread*/lastPoster* fields", () => {
		const result = composeForumDisplay({
			structure: makeStructure(),
			summary: makeSummary(),
			gate: makeGate(),
			bucket: "member",
		});
		expect(result.forum.lastThreadId).toBe(99);
		expect(result.forum.lastThreadSubject).toBe("Hello");
		expect(result.forum.lastPostAt).toBe(1_700_000_000);
		expect(result.forum.lastPoster).toBe("alice");
		expect(result.forum.lastPosterId).toBe(5);
		expect(result.topicHidden).toBe(false);
	});

	it("hides the topic line (numeric kept) on gate failure or viewer visibility", () => {
		for (const gate of [
			undefined,
			makeGate({ authorId: 6 }),
			makeGate({ visibility: "members" }),
		]) {
			const result = composeForumDisplay({
				structure: makeStructure(),
				summary: makeSummary(),
				gate,
				bucket: "anon",
			});
			expect(result.forum.threads).toBe(12);
			expect(result.forum.lastThreadId).toBe(0);
			expect(result.topicHidden).toBe(true);
		}
	});
});

describe("gateTopicIds", () => {
	it("keeps unique positive ids in order", () => {
		expect(gateTopicIds([5, 0, -1, 5, 7.5, 9])).toEqual([5, 9]);
	});
});
