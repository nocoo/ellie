import type { Page } from "@playwright/test";

export class SearchPage {
	constructor(private page: Page) {}

	async goto() {
		await this.page.goto("/search");
		await this.page.waitForLoadState("load");
	}

	get searchInput() {
		return this.page.locator('main input[name="q"]');
	}

	get searchButton() {
		return this.page.locator("main").getByRole("button", { name: "搜索" });
	}

	get results() {
		return this.page.getByTestId("thread-item").locator('a[href^="/threads/"]:visible');
	}

	get noResults() {
		return this.page.locator("text=未找到相关结果");
	}

	get emptyPrompt() {
		return this.page.locator("text=输入关键词开始搜索");
	}

	async search(query: string) {
		await this.searchInput.fill(query);
		await this.searchButton.click();
		await this.page.waitForLoadState("load");
	}
}
