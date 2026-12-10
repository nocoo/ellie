import type { Page } from "@playwright/test";
import { FORM } from "../fixtures/selectors";

export class LoginPage {
	constructor(private page: Page) {}

	async goto() {
		await this.page.goto("/login");
		await this.page.waitForLoadState("load");
	}

	get usernameInput() {
		return this.page.locator(FORM.usernameInput);
	}

	get passwordInput() {
		return this.page.locator(FORM.passwordInput);
	}

	get submitButton() {
		return this.page.locator(FORM.submitButton);
	}

	get errorMessage() {
		return this.page.locator('[data-testid="error-message"], .text-destructive');
	}

	async fillUsername(username: string) {
		await this.usernameInput.fill(username);
	}

	async fillPassword(password: string) {
		await this.passwordInput.fill(password);
	}

	async fillCredentials(username: string, password: string) {
		await this.fillUsername(username);
		await this.fillPassword(password);
	}

	async submit() {
		await this.submitButton.waitFor({ state: "visible" });
		await this.page.waitForFunction(
			(sel) => {
				const btn = document.querySelector(sel) as HTMLButtonElement | null;
				return btn !== null && !btn.disabled;
			},
			FORM.submitButton,
			{ timeout: 60_000 },
		);
		await this.submitButton.click();
	}

	async login(username: string, password: string) {
		await this.fillCredentials(username, password);
		await this.submit();
		await this.page.waitForURL((url) => !url.pathname.includes("/login"), {
			timeout: 10000,
		});
	}
}
