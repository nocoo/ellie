import type { Page } from "@playwright/test";

export class MessagePage {
	constructor(private page: Page) {}

	async goto() {
		await this.page.goto("/messages");
		await this.page
			.locator('a[href^="/messages/"], :text("收信箱为空"), :text("发信箱为空")')
			.first()
			.waitFor({ state: "visible", timeout: 15_000 })
			.catch(() => {});
	}

	get heading() {
		return this.page.locator("h1");
	}

	get messageItems() {
		return this.page.locator('a[href^="/messages/"]');
	}

	get composeButton() {
		return this.page.locator('button:has-text("写站内信")');
	}

	get emptyState() {
		return this.page.getByText(/收信箱为空|发信箱为空/);
	}

	get composeDialog() {
		return this.page.locator('[role="dialog"]');
	}
}
