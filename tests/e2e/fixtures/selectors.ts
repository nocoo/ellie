export const NAV = {
	logo: 'a[href="/"]',
	themeToggle: 'button[aria-label*="mode"], button[aria-label*="theme"]',
	searchLink: 'a[href="/search"]',
	userMenu: '[data-testid="user-menu"]',
} as const;

export const FORM = {
	usernameInput: 'input[id="username"]',
	passwordInput: 'input[id="password"]',
	submitButton: 'button[type="submit"]',
} as const;

export const FORUM = {
	newThreadButton: 'button:has-text("发表新帖")',
	threadList: ".divide-y",
	threadItem: ".divide-y > div",
} as const;

export const THREAD = {
	postCard: '[data-testid="post-card"], .bg-basalt-card',
	replyButton: 'button:has-text("回复")',
	postContent: ".prose",
} as const;

export const DIALOG = {
	overlay: '[role="dialog"]',
	closeButton: 'button[aria-label="Close"]',
} as const;

export const USER = {
	avatar: 'img[alt*="avatar"], .avatar',
	statsCards: '[data-testid="stats-cards"]',
	tabNav: "div.flex.items-center.gap-1",
} as const;

export const SEARCH = {
	input: 'input[name="q"], input[placeholder*="搜索"], input[type="search"]',
	submitButton: 'button:has-text("搜索")',
	typeTabs: ".flex.items-center.gap-1.border-b",
} as const;
