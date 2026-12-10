import type { Page } from "@playwright/test";
import { DIALOG, FORUM } from "../fixtures/selectors";

export class ForumPage {
	constructor(private page: Page) {}

	async goto(forumId: number) {
		await this.page.goto(`/forums/${forumId}`);
		await this.page.waitForLoadState("load");
	}

	get heading() {
		return this.page.locator("h1");
	}

	get newThreadButton() {
		return this.page.locator(FORUM.newThreadButton).first();
	}

	get threadList() {
		return this.page.locator('[class*="CardContent"] > div, .p-0 > div').filter({
			has: this.page.locator('a[href^="/threads/"]'),
		});
	}

	get threadItems() {
		return this.page.locator('a[href^="/threads/"]');
	}

	get breadcrumbs() {
		return this.page.getByRole("navigation", { name: "面包屑" });
	}

	get emptyState() {
		return this.page.getByText("暂无主题", { exact: true });
	}

	async clickNewThread() {
		await this.newThreadButton.click();
		await this.page.locator(DIALOG.overlay).waitFor({ state: "visible" });
	}
}
