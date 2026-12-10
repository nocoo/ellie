import type { Page } from "@playwright/test";
import { DIALOG, THREAD } from "../fixtures/selectors";

export class ThreadPage {
	constructor(private page: Page) {}

	async goto(threadId: number) {
		await this.page.goto(`/threads/${threadId}`);
		await this.page
			.locator('h1, [data-testid="post-card"], .bg-basalt-card, :text("该帖子不存在")')
			.first()
			.waitFor({ state: "visible", timeout: 15_000 })
			.catch(() => {});
	}

	get heading() {
		return this.page.locator("h1");
	}

	get breadcrumbs() {
		return this.page.getByRole("navigation", { name: "面包屑" });
	}

	get postCards() {
		return this.page
			.locator(THREAD.postCard)
			.filter({ has: this.page.locator(THREAD.postContent) });
	}

	get authorInfo() {
		return this.page.locator('a[href^="/users/"]').first();
	}

	get replyButton() {
		return this.page.locator(THREAD.replyButton).first();
	}

	get replyDialog() {
		return this.page.locator(DIALOG.overlay);
	}

	get replyDialogTitle() {
		return this.replyDialog.locator("text=回复帖子");
	}

	get replyEditor() {
		return this.replyDialog.locator("textarea, [contenteditable=true]").first();
	}

	get submitReplyButton() {
		return this.replyDialog.getByRole("button", { name: "发送回复" });
	}

	async openReplyDialog() {
		await this.replyButton.click();
		await this.replyDialog.waitFor({ state: "visible" });
	}

	async submitReply(content: string) {
		await this.openReplyDialog();
		await this.replyEditor.fill(content);
		await this.submitReplyButton.click();
		await this.replyDialog.waitFor({ state: "hidden" });
	}
}
