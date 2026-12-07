import { type User, UserRole, UserStatus } from "@ellie/types";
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

vi.mock("@/components/forum/forum-logo", () => ({
	ForumLogo: ({ alt }: { alt?: string }) => <span data-logo={alt ?? "logo"} />,
}));

vi.mock("@/components/forum/user-popover", () => ({
	UserPopover: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/forum/user-avatar", () => ({
	UserAvatar: ({ alt, className }: { alt: string; className?: string }) => (
		<img alt={alt} className={className} />
	),
}));

vi.mock("@/components/forum/post-sidebar-message-button", () => ({
	PostSidebarMessageButton: ({ username }: { username: string }) => (
		<button type="button" data-testid="sidebar-msg-btn">
			发站内信 {username}
		</button>
	),
}));

import { PostSidebar } from "@/components/forum/post-sidebar";
import { SiteFooter } from "@/components/forum/site-footer";
import { buildGlobalFooterViewModel } from "@/viewmodels/forum/footer";

function makeAuthor(overrides: Partial<User> = {}): User {
	return {
		id: 75110,
		username: "同济老校友",
		email: "a@example.com",
		role: UserRole.User,
		status: UserStatus.Active,
		groupId: 1,
		groupTitle: "资深会员",
		groupColor: "#0f766e",
		groupStars: 4,
		customTitle: "四平路常客",
		campus: "四平路校区",
		credits: 24680,
		coins: 1250,
		posts: 1520,
		threads: 88,
		digestPosts: 5,
		regDate: 1104537600,
		lastVisit: 1700000000,
		lastActivity: 1700000000,
		avatarPath: "/avatars/75110.png",
		bio: "",
		signature: "",
		gender: 0,
		birthYear: 0,
		birthMonth: 0,
		birthDay: 0,
		location: "",
		qq: "",
		site: "",
		...overrides,
	};
}

describe("SiteFooter", () => {
	it("omits right-side navigation links while keeping brand and copyright credits", () => {
		const vm = buildGlobalFooterViewModel({
			"general.site.copyright_years": "2003-2026",
			"general.site.copyright": "hexly.ai",
			"general.site.icp_number": "沪ICP备00000000号",
		});

		const html = renderToStaticMarkup(<SiteFooter vm={vm} />);

		expect(html).toContain('data-testid="site-footer"');
		expect(html).toContain("2003-2026");
		expect(html).toContain("hexly.ai");
		expect(html).toContain("沪ICP备00000000号");
		expect(html).not.toContain("<nav");
		expect(html).not.toContain("图纹致谢");
		expect(html).not.toContain("mailto:hi@tongji.net");
		expect(html).not.toContain("<a ");
	});
});

describe("PostSidebar", () => {
	it("renders refined spacing, hierarchy, compact stat cells with exact titles, and clean dl metadata", () => {
		const html = renderToStaticMarkup(
			<PostSidebar author={makeAuthor()} avatarPath="/avatars/75110.png" />,
		);

		expect(html).toContain("w-[188px]");
		expect(html).toContain("px-4 py-4");
		expect(html).toContain("text-sm font-semibold");
		expect(html).toContain("同济老校友");
		expect(html).toContain("资深会员");
		expect(html).toContain("四平路校区");
		expect(html).toContain("1.5K");
		expect(html).toContain('title="回复 1,520"');
		expect(html).toContain("2.5万");
		expect(html).toContain('title="积分 24,680"');
		expect(html).toContain("<dl");
		expect(html).toContain(">UID<");
		expect(html).not.toContain(">UID:<");
		expect(html).toContain('data-testid="sidebar-msg-btn"');
	});

	it("keeps identical width for anonymous posts so floor borders stay aligned", () => {
		const html = renderToStaticMarkup(<PostSidebar author={null} avatarPath="" isAnonymous />);

		expect(html).toContain("w-[188px]");
		expect(html).toContain("px-4 py-4");
		expect(html).toContain("匿名");
		expect(html).not.toContain('data-testid="post-sidebar-stats"');
	});
});
