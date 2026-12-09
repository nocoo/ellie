import { expect, test } from "./fixtures";

const SEEDED_REPLY_POST_ID = 700024;
const SEEDED_THREAD_ID = 662174;
const SEEDED_RECIPIENT_ID = 3;

test.describe("Feature: Forum Community & Public Surfaces", () => {
	test("Given I am anonymous, When I hit /api/live, /default-avatar.gif, and /register, Then health and public surfaces respond without auth redirects", async ({
		page,
		request,
	}) => {
		const liveRes = await request.get("/api/live");
		expect(liveRes.status()).toBe(200);
		const liveBody = (await liveRes.json()) as { status?: string };
		expect(liveBody.status).toBeTruthy();

		const avatarRes = await request.get("/default-avatar.gif", { maxRedirects: 0 });
		expect(avatarRes.status()).toBe(200);
		expect(avatarRes.headers()["content-type"]).toContain("image/gif");

		const pageErrors: string[] = [];
		page.on("pageerror", (err) => pageErrors.push(err.message));
		await page.goto("/register");
		await page.waitForLoadState("networkidle");
		await expect(page).toHaveURL(/\/register/);
		await expect(page.locator("main")).toBeVisible();
		expect(pageErrors).toEqual([]);
	});

	test("Given I open /me or /posts/:id, When authenticated, Then /me renders account sections and /posts/:id locates its thread", async ({
		page,
		loginAs,
	}) => {
		await page.goto("/me");
		await expect(page).toHaveURL(/\/login(\?|$)/);

		await loginAs("e2etest");
		const pageErrors: string[] = [];
		page.on("pageerror", (err) => pageErrors.push(err.message));

		await page.goto("/me");
		await page.waitForLoadState("networkidle");
		await expect(page.getByRole("heading", { name: "我的账号" })).toBeVisible();
		await expect(page.locator("#email")).toBeVisible();
		await expect(page.locator("#avatar")).toBeVisible();
		await expect(page.locator('a[href="/users/100"]').first()).toBeVisible();

		await page.goto(`/posts/${SEEDED_REPLY_POST_ID}`);
		await page.waitForURL(new RegExp(`/threads/${SEEDED_THREAD_ID}`), { timeout: 15_000 });
		await expect(page.locator("h1")).toBeVisible();
		expect(pageErrors).toEqual([]);
	});

	test("Given I am logged in, When I open /checkin, Then check-in status renders and persists after submitting within the daily window", async ({
		page,
		loginAs,
	}) => {
		await loginAs("e2etest");
		const pageErrors: string[] = [];
		page.on("pageerror", (err) => pageErrors.push(err.message));

		await page.goto("/checkin");
		await page.waitForLoadState("networkidle");
		await expect(page.getByRole("heading", { name: "每日签到" })).toBeVisible();
		await expect(page.getByText("累计签到")).toBeVisible();

		const submitBtn = page.getByRole("button", { name: "签到", exact: true });
		if (await submitBtn.isVisible()) {
			await page.locator("fieldset button[aria-pressed]").first().click();
			await page.locator("#checkin-message").fill("E2E daily checkin smoke");
			await submitBtn.click();
			await expect(page.getByRole("heading", { name: "今天已签到" })).toBeVisible({
				timeout: 15_000,
			});

			await page.reload();
			await page.waitForLoadState("networkidle");
			await expect(page.getByRole("heading", { name: "今天已签到" })).toBeVisible();
		} else {
			await expect(
				page
					.getByRole("heading", { name: "今天已签到" })
					.or(page.getByRole("heading", { name: "签到尚未开放" })),
			).toBeVisible();
		}

		expect(pageErrors).toEqual([]);
	});

	test("Given I am logged in, When I send a private message via /messages?to=:id, Then it appears in my outbox", async ({
		page,
		loginAs,
	}) => {
		await loginAs("e2etest");
		const pageErrors: string[] = [];
		page.on("pageerror", (err) => pageErrors.push(err.message));

		const subject = `E2E PM ${Date.now()}`;
		await page.goto(`/messages?to=${SEEDED_RECIPIENT_ID}`);
		await page.waitForLoadState("networkidle");

		const dialog = page.getByRole("dialog");
		await expect(dialog).toBeVisible({ timeout: 10_000 });
		await expect(dialog.getByText("写站内信")).toBeVisible();
		await dialog.locator("#subject").fill(subject);
		await dialog.locator("#content").fill("Smoke test private message body.");
		await dialog.getByRole("button", { name: "发送", exact: true }).click();
		await expect(dialog).toBeHidden({ timeout: 15_000 });

		await page.goto("/messages?box=outbox");
		await page.waitForLoadState("networkidle");
		await expect(page.getByText(subject).first()).toBeVisible({ timeout: 10_000 });
		expect(pageErrors).toEqual([]);
	});
});
