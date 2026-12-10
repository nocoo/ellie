import type { Page } from "@playwright/test";
import { NAV } from "../fixtures/selectors";

export class HomePage {
	constructor(private page: Page) {}

	async goto() {
		await this.page.goto("/");
		await this.page.waitForLoadState("load");
	}

	get logo() {
		return this.page.locator(NAV.logo);
	}

	get forumGroups() {
		return this.page.locator('section[id^="forum-group-"]');
	}

	get digestShowcase() {
		return this.page.locator('a[href="/digest"]').first();
	}

	get homeFooter() {
		return this.page.locator("footer, .text-muted-foreground").last();
	}

	async isLoaded() {
		const hasGroups = await this.forumGroups
			.first()
			.isVisible()
			.catch(() => false);
		const hasEmpty = await this.page
			.locator("text=暂无版块")
			.isVisible()
			.catch(() => false);
		return hasGroups || hasEmpty;
	}
}
