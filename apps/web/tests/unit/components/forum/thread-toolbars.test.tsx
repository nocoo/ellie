import type { Thread } from "@ellie/types";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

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

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/components/forum/forum-toast", () => ({
	useForumToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

vi.mock("@nocoo/basalt/components/dropdown-menu", () => ({
	DropdownMenu: ({ children }: { children: ReactNode }) => (
		<div data-testid="mock-dropdown">{children}</div>
	),
	DropdownMenuTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
	DropdownMenuContent: ({ children }: { children: ReactNode }) => (
		<div data-testid="mock-dropdown-content">{children}</div>
	),
	DropdownMenuItem: ({ children, className }: { children: ReactNode; className?: string }) => (
		<button type="button" role="menuitem" className={className}>
			{children}
		</button>
	),
}));

vi.mock("@nocoo/basalt/primitives/dropdown-menu", () => ({
	DropdownMenuSeparator: () => <hr />,
}));

vi.mock("@nocoo/basalt/components/popover", () => ({
	Popover: ({ children }: { children: ReactNode }) => <>{children}</>,
	PopoverTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
	PopoverContent: ({ children }: { children: ReactNode }) => (
		<div data-testid="mock-popover-content">{children}</div>
	),
}));

vi.mock("@nocoo/basalt/components/confirm-dialog", () => ({
	ConfirmDialog: () => null,
}));
vi.mock("@/components/forum/sticky-dialog", () => ({ StickyDialog: () => null }));
vi.mock("@/components/forum/highlight-dialog", () => ({ HighlightDialog: () => null }));
vi.mock("@/components/forum/digest-dialog", () => ({ DigestDialog: () => null }));
vi.mock("@/components/forum/move-dialog", () => ({ MoveDialog: () => null }));
vi.mock("@/components/forum/floating-toolbar", () => ({ FloatingToolbar: () => null }));
vi.mock("@/components/forum/post-card", () => ({
	PostCard: ({ post }: { post: { id: number } }) => <div data-testid={`post-${post.id}`} />,
}));
vi.mock("@/components/forum/reply-dialog", () => ({ ReplyDialog: () => null }));

import { PagePagination } from "@/components/forum/page-pagination";
import { ThreadModMenu } from "@/components/forum/thread-mod-menu";
import { ThreadPostsClient } from "@/components/forum/thread-posts-client";

function makeThread(overrides: Partial<Thread> = {}): Thread {
	return {
		id: 671274,
		forumId: 12,
		authorId: 100,
		authorName: "alice",
		authorAvatarPath: "",
		subject: "测试主题",
		createdAt: 1700000000,
		lastPostAt: 1700003600,
		lastPoster: "bob",
		lastPosterId: 200,
		lastPosterAvatarPath: "",
		replies: 454,
		views: 18920,
		closed: 0,
		sticky: 0,
		digest: 1,
		special: 0,
		highlight: 0,
		recommends: 0,
		typeName: "",
		isAuthorFirstThread: false,
		isRecommended: true,
		...overrides,
	};
}

describe("PagePagination (Plan B unified h-8 pagination + Popover jump)", () => {
	it("renders solid active current page, compact ~7-slot window, and Popover jump pill without redundant total", () => {
		const html = renderToStaticMarkup(
			<PagePagination page={4} pages={23} total={454} basePath="/threads/671274" compact />,
		);

		expect(html).toContain('aria-current="page"');
		expect(html).toContain("bg-basalt-primary");
		expect(html).not.toContain('disabled=""');
		// Compact window around page 4 of 23: 1 … 3 4 5 … 23 (no page 2 or 22)
		expect(html).toContain('href="/threads/671274"');
		expect(html).toContain('href="/threads/671274/3"');
		expect(html).toContain('href="/threads/671274/5"');
		expect(html).toContain('href="/threads/671274/23"');
		expect(html).not.toContain('href="/threads/671274/2"');
		expect(html).not.toContain('href="/threads/671274/22"');
		// Popover jump pill shows page/pages; no duplicate "共 454" or raw "去第"
		expect(html).toContain('data-testid="jump-to-page-trigger"');
		expect(html).toContain("4 / 23 页");
		expect(html).not.toContain("共 454");
		expect(html).not.toContain("去第");
	});

	it("renders total count when showTotal is enabled (forum list surface)", () => {
		const html = renderToStaticMarkup(
			<PagePagination
				page={1}
				pages={12}
				total={1234}
				totalLabel="个主题"
				showTotal
				compact
				basePath="/forums/12"
			/>,
		);

		expect(html).toContain("共 1,234 个主题");
		expect(html).toContain("1 / 12 页");
	});
});

describe("ThreadModMenu (Plan B single grouped header dropdown)", () => {
	it("returns null when viewer has no moderation permissions", () => {
		const html = renderToStaticMarkup(
			<ThreadModMenu
				threadId={671274}
				forumId={12}
				sticky={0}
				digest={0}
				highlight={0}
				closed={false}
				isRecommended={false}
				canManageThread={false}
				canMoveThread={false}
				canDeleteThread={false}
			/>,
		);
		expect(html).toBe("");
	});

	it("shows active count badge and grouped moderation items with status pills", () => {
		const html = renderToStaticMarkup(
			<ThreadModMenu
				threadId={671274}
				forumId={12}
				sticky={1}
				digest={2}
				highlight={0}
				closed={false}
				isRecommended={true}
				canManageThread={true}
				canMoveThread={true}
				canDeleteThread={true}
			/>,
		);

		expect(html).toContain('data-testid="thread-mod-menu-trigger"');
		expect(html).toContain("管理 (3)");
		expect(html).toContain("展示与推荐");
		expect(html).toContain("流转与状态");
		expect(html).toContain("已置顶");
		expect(html).toContain("精华 II");
		expect(html).toContain("取消推荐");
		expect(html).toContain("移动到版块…");
		expect(html).toContain("删除主题");
	});
});

describe("ThreadPostsClient (Plan B top single-row + bottom matte card bookend)", () => {
	it("renders clean single-row top bar and matte card bottom bar with back-to-forum link and zero mod buttons", () => {
		const pagination = <PagePagination page={4} pages={23} basePath="/threads/671274" compact />;
		const html = renderToStaticMarkup(
			<ThreadPostsClient
				thread={makeThread()}
				posts={[]}
				canModerateForum={true}
				currentUserId={1}
				currentUserRole={1}
				selfEmailVerifiedAt={1700000000}
				pagination={pagination}
				backHref="/forums/12/2"
			/>,
		);

		expect(html).toContain('data-testid="thread-toolbar-top"');
		expect(html).toContain('data-testid="thread-toolbar-bottom"');
		expect(html).toContain("rounded-xl border border-basalt-border bg-basalt-card");
		expect(html).toContain('href="/forums/12/2"');
		expect(html).toContain("返回版块");
		expect(html).not.toContain('data-testid="thread-mod-menu-trigger"');
		expect(html).not.toContain("删除主题");
	});

	it("omits top bar when closed and single-page, while preserving bottom back-to-forum card", () => {
		const html = renderToStaticMarkup(
			<ThreadPostsClient
				thread={makeThread({ closed: 1 })}
				posts={[]}
				canModerateForum={false}
				currentUserId={null}
				currentUserRole={null}
				selfEmailVerifiedAt={null}
				pagination={null}
				backHref="/forums/12"
			/>,
		);

		expect(html).not.toContain('data-testid="thread-toolbar-top"');
		expect(html).toContain('data-testid="thread-toolbar-bottom"');
		expect(html).toContain("返回版块");
		expect(html).not.toContain(">回复<");
	});
});
