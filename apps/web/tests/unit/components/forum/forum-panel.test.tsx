import { type ForumTreeNode, ForumType } from "@ellie/types";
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

vi.mock("@/components/forum/user-popover", () => ({
	UserPopover: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/forum/user-avatar", () => ({
	ForumAvatar: ({ userName }: { userName: string }) => <span data-avatar={userName} />,
}));

import { ForumPanel } from "@/components/forum/forum-panel";

function makeNode(overrides: Partial<ForumTreeNode> & { id: number }): ForumTreeNode {
	return {
		parentId: 1,
		name: `版块 ${overrides.id}`,
		description: "",
		icon: "",
		displayOrder: overrides.id,
		threads: 120,
		posts: 3450,
		type: ForumType.Forum,
		status: 1,
		moderators: "",
		moderatorList: [],
		todayThreads: 0,
		lastThreadId: 500,
		lastPostAt: 1700000000,
		lastPoster: "alice",
		lastPosterId: 42,
		lastPosterAvatarPath: "",
		lastThreadSubject: "测试最新主题",
		children: [],
		...overrides,
	};
}

describe("ForumPanel & ForumCard (#0 alignment, #2 status dot + hit target, #4 plain-text desc)", () => {
	it("wide layout renders column header, separate thread/post cells, plain-text description, status dot, and inline moderator overflow", () => {
		const forums = [
			makeNode({
				id: 111,
				name: "就业与实习",
				description:
					'工作实习请在此发布，<u>本版禁止兼职信息</u> <a href="http://bbs.tongji.net/thread-1-1-1.html">必读</a>',
				threads: 94669,
				posts: 251340,
				moderatorList: [
					{ id: 1, name: "Dons" },
					{ id: 2, name: "猫七之翼" },
					{ id: 3, name: "第三版主" },
				],
				children: [makeNode({ id: 2420, name: "LaTeX与学位论文", type: ForumType.Sub })],
			}),
			makeNode({
				id: 145,
				name: "土木建筑",
				description: "",
				threads: 3087,
				posts: 12921,
			}),
		];

		const html = renderToStaticMarkup(<ForumPanel forums={forums} layout="wide" />);

		// #0: column header & separate right-aligned thread / post cells
		expect(html).toContain('data-testid="forum-wide-header"');
		expect(html).toContain("版块与简介");
		expect(html).toContain('data-testid="forum-stats-desktop"');
		expect(html).toContain("94,669");
		expect(html).toContain('data-testid="forum-stats-posts"');
		expect(html).toContain("251,340");
		// #0: inline moderator cap (2 shown + +1 overflow)
		expect(html).toContain('data-testid="forum-meta-版主"');
		expect(html).toContain("Dons");
		expect(html).toContain("猫七之翼");
		expect(html).toContain("+1");
		expect(html).not.toContain("第三版主</span>");
		// #0: empty description shows quiet placeholder to lock 2-row rhythm
		expect(html).toContain("暂无版块简介");
		// #2: status dot replaces repeated /icons/forum.svg + stretched card link
		expect(html).toContain('data-testid="forum-status-dot"');
		expect(html).not.toContain("/icons/forum.svg");
		expect(html).not.toContain("/icons/forum_new.svg");
		expect(html).toContain("after:inset-0");
		// #4: raw <u> and embedded <a> stripped from card description
		expect(html).toContain("工作实习请在此发布，本版禁止兼职信息 必读");
		expect(html).not.toContain("<u>");
		expect(html).not.toContain("thread-1-1-1.html");
		// Sub-forum chip preserved with z-10
		expect(html).toContain("LaTeX与学位论文");
	});

	it("grid layout renders quiet tail spacer on odd counts instead of sm:col-span-2 and locks 2-row cells", () => {
		const oddForums = [
			makeNode({
				id: 161,
				name: "社团之友",
				moderatorList: [{ id: 10, name: "社团联" }],
			}),
			makeNode({ id: 326, name: "逐日科幻协会" }),
			makeNode({ id: 153, name: "动漫家园", lastPostAt: 0 }),
		];

		const html = renderToStaticMarkup(<ForumPanel forums={oddForums} layout="grid" />);

		expect(html).toContain('data-testid="forum-grid-spacer"');
		expect(html).toContain("共 3 个版块");
		expect(html).not.toContain("sm:col-span-2");
		expect(html).toContain('data-testid="forum-meta-版主"');
		expect(html).toContain("暂无最新主题");
		expect(html).toContain('data-testid="forum-status-dot"');

		// Even count should not render tail spacer
		const evenHtml = renderToStaticMarkup(
			<ForumPanel forums={oddForums.slice(0, 2)} layout="grid" />,
		);
		expect(evenHtml).not.toContain('data-testid="forum-grid-spacer"');
	});
});
