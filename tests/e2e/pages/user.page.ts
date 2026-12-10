import type { Page } from "@playwright/test";
import { USER } from "../fixtures/selectors";

export class UserPage {
	constructor(private page: Page) {}

	async goto(userId: number) {
		await this.page.goto(`/users/${userId}`);
		await this.page.waitForLoadState("load");
	}

	get avatar() {
		return this.page.locator(USER.avatar).first();
	}

	get username() {
		return this.page.locator("h1");
	}

	get roleBadge() {
		return this.page.locator('[class*="badge"]').first();
	}

	get statsCards() {
		return this.page.locator(".grid-cols-5 > a, .grid-cols-5 > div").filter({
			has: this.page.locator("span.tabular-nums"),
		});
	}

	get threadsCard() {
		return this.page.locator('a[href*="tab=threads"]');
	}

	get postsCard() {
		return this.page.locator('a[href*="tab=posts"]');
	}

	get tabNav() {
		return this.page.getByRole("navigation", { name: "用户内容分类" });
	}

	get threadsTab() {
		return this.page.locator('a[href*="tab=threads"], span:has-text("主题")');
	}

	get postsTab() {
		return this.page.locator('a[href*="tab=posts"], span:has-text("回帖")');
	}

	get digestTab() {
		return this.page.locator('a[href*="tab=digest"], span:has-text("精华")');
	}

	async goToThreadsTab() {
		await this.threadsCard.click();
		await this.page.waitForLoadState("load");
	}

	async goToPostsTab() {
		await this.postsCard.click();
		await this.page.waitForLoadState("load");
	}
}
