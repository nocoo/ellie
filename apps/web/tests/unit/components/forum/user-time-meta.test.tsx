import { type ForumTreeNode, ForumType, type Thread } from "@ellie/types";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/image", () => ({
	default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => (
		<img src={src} alt={alt} className={className} />
	),
}));

vi.mock("next/link", () => ({
	default: ({
		href,
		children,
		prefetch: _prefetch,
		...rest
	}: {
		href: string;
		children: ReactNode;
		prefetch?: boolean;
		[key: string]: unknown;
	}) => (
		<a href={href} {...rest}>
			{children}
		</a>
	),
}));

vi.mock("@/components/forum/user-popover", () => ({
	UserPopover: ({
		userId,
		children,
		triggerClassName,
	}: {
		userId: number;
		children: ReactNode;
		triggerClassName?: string;
	}) => (
		<span data-popover-user={userId} className={triggerClassName}>
			{children}
		</span>
	),
}));

vi.mock("@/components/forum/user-avatar", () => ({
	ForumAvatar: ({ userName, className }: { userName: string; className?: string }) => (
		<span data-avatar={userName} className={className} />
	),
}));

import { DigestCard } from "@/components/forum/digest-card";
import { ForumCard } from "@/components/forum/forum-card";
import { HomeShowcaseItem } from "@/components/forum/home-showcase";
import { ThreadItem } from "@/components/forum/thread-item";
import { ThreadListHeader } from "@/components/forum/thread-list-header";
import { enrichThreads } from "@/viewmodels/forum/thread-list";

// 2023-10-05 14:23:00+08:00
const OLD_TS = Date.parse("2023-10-05T06:23:00Z") / 1000;
// 2026-12-06 08:15:00+08:00
const RECENT_TS = Date.parse("2026-12-06T00:15:00Z") / 1000;
// Fixed wall clock: 2026-12-07 10:00:00+08:00
const FIXED_NOW = new Date("2026-12-07T02:00:00Z");

function assertAvatarNameTimeOrder(
	html: string,
	name: string,
	relativeText: string,
	exactTitle: string,
) {
	const avatarIdx = html.indexOf(`data-avatar="${name}"`);
	const nameIdx = html.indexOf(`>${name}<`);
	const titleIdx = html.indexOf(`title="${exactTitle}"`);
	const relIdx = html.indexOf(`>${relativeText}</time>`);
	expect(avatarIdx).toBeGreaterThan(-1);
	expect(nameIdx).toBeGreaterThan(avatarIdx);
	expect(titleIdx).toBeGreaterThan(nameIdx);
	expect(relIdx).toBeGreaterThan(titleIdx);
}

function makeThread(overrides: Partial<Thread> = {}): Thread {
	return {
		id: 1001,
		forumId: 10,
		authorId: 42,
		authorName: "alice",
		authorAvatarPath: "/a.png",
		subject: "同济统一布局测试主题",
		createdAt: OLD_TS,
		lastPostAt: RECENT_TS,
		lastPoster: "bob",
		lastPosterId: 88,
		lastPosterAvatarPath: "/b.png",
		replies: 12,
		views: 345,
		closed: 0,
		sticky: 0,
		digest: 1,
		special: 0,
		highlight: 0,
		recommends: 3,
		typeName: "",
		isAuthorFirstThread: false,
		isRecommended: false,
		...overrides,
	};
}

function makeForumNode(overrides: Partial<ForumTreeNode> = {}): ForumTreeNode {
	return {
		id: 10,
		parentId: 1,
		name: "测试版块",
		description: "版块简介",
		icon: "",
		displayOrder: 1,
		threads: 10,
		posts: 20,
		type: ForumType.Forum,
		status: 1,
		moderators: "",
		moderatorList: [],
		todayThreads: 0,
		lastThreadId: 1001,
		lastPostAt: OLD_TS,
		lastPoster: "alice",
		lastPosterId: 42,
		lastPosterAvatarPath: "/a.png",
		lastThreadSubject: "测试最新主题",
		children: [],
		...overrides,
	};
}

describe("Unified [Avatar → Username → RelativeTime(hover exact)] layout across all surfaces", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(FIXED_NOW);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("HomeShowcaseItem renders 16px avatar → username → relative time with exact hover title", () => {
		const html = renderToStaticMarkup(
			<HomeShowcaseItem
				item={{
					id: 1,
					subject: "测试精华",
					forumId: 10,
					forumName: "就业与实习",
					digest: 1,
					replies: 5,
					views: 100,
					userId: 42,
					userName: "alice",
					avatarPath: "/a.png",
					at: OLD_TS,
				}}
			/>,
		);
		expect(html).toContain("h-4 w-4 shrink-0");
		assertAvatarNameTimeOrder(html, "alice", "3年2个月前", "2023-10-05 14:23");
	});

	it("ForumCard wide & grid layouts both follow avatar → username → relative time with elevated tooltip", () => {
		const wideHtml = renderToStaticMarkup(<ForumCard forum={makeForumNode()} layout="wide" />);
		assertAvatarNameTimeOrder(wideHtml, "alice", "3年2个月前", "2023-10-05 14:23");
		expect(wideHtml).toContain('data-testid="last-post-date"');
		expect(wideHtml).toContain("relative z-10");

		const gridHtml = renderToStaticMarkup(<ForumCard forum={makeForumNode()} layout="grid" />);
		assertAvatarNameTimeOrder(gridHtml, "alice", "3年2个月前", "2023-10-05 14:23");
		expect(gridHtml).toContain('data-testid="last-post-date-grid"');
	});

	it("ThreadItem uses H1 4-column desktop layout with 16px avatars in author/last-post cols, indented relative times, and sticky tint", () => {
		const [item] = enrichThreads([makeThread({ sticky: 1, replies: 88 })], { postsPerPage: 20 });
		if (!item) throw new Error("expected enriched thread item");

		const html = renderToStaticMarkup(<ThreadItem item={item} postsPerPage={20} />);
		assertAvatarNameTimeOrder(html, "alice", "3年2个月前", "2023-10-05 14:23");
		assertAvatarNameTimeOrder(html, "bob", "1天前", "2026-12-06 08:15");
		expect(html).toContain('data-testid="thread-author-meta"');
		expect(html).toContain('data-testid="thread-last-post-meta"');
		expect(html).toContain('data-testid="thread-row-stats-desktop"');
		expect(html).toContain("pl-[22px]");
		expect(html).toContain("bg-basalt-muted/25");
		expect(html).toContain("text-basalt-primary");

		// 0 replies with identical author/time renders quiet empty placeholder in last-post column
		const [noReply] = enrichThreads(
			[
				makeThread({
					replies: 0,
					lastPosterId: 42,
					lastPoster: "alice",
					lastPostAt: OLD_TS,
				}),
			],
			{ postsPerPage: 20 },
		);
		if (!noReply) throw new Error("expected enriched thread item");
		const noReplyHtml = renderToStaticMarkup(<ThreadItem item={noReply} postsPerPage={20} />);
		expect(noReplyHtml).toContain("暂无回复");
	});

	it("DigestCard and ThreadListHeader share the same H1 4-column geometry", () => {
		const headerHtml = renderToStaticMarkup(<ThreadListHeader />);
		expect(headerHtml).toContain('data-testid="thread-list-header"');
		expect(headerHtml).toContain("w-[144px]");
		expect(headerHtml).toContain("w-[88px]");
		expect(headerHtml).toContain("w-[152px]");

		const html = renderToStaticMarkup(<DigestCard thread={makeThread()} badges={[]} />);
		assertAvatarNameTimeOrder(html, "alice", "3年2个月前", "2023-10-05 14:23");
		assertAvatarNameTimeOrder(html, "bob", "1天前", "2026-12-06 08:15");
		expect(html).toContain('data-testid="digest-author-meta"');
		expect(html).toContain('data-testid="digest-last-post-meta"');
		expect(html).toContain('data-testid="thread-row-stats-desktop"');
	});
});
