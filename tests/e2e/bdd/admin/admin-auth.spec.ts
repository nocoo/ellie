import { expect, test } from "../../admin/fixtures/admin-base";

test.describe("Feature: Admin Authentication Gate", () => {
	test("Given I am anonymous or out-of-whitelist, When I open /admin, Then I am redirected to /login", async ({
		page,
		loginAsAdmin,
	}) => {
		await page.goto("/admin");
		await expect(page).toHaveURL(/\/login(\?|$)/);

		await loginAsAdmin("not-an-admin@example.invalid");
		await page.goto("/admin");
		await expect(page).toHaveURL(/\/login(\?|$)/);
	});

	test("Given my email is in ADMIN_EMAILS, When I open /admin, Then dashboard and statistics render", async ({
		page,
		loginAsAdmin,
	}) => {
		await loginAsAdmin();
		await page.goto("/admin");
		await expect(page).toHaveURL(/\/admin(\/|$)/);
		await expect(
			page.locator("main [data-basalt-surface-root]").getByRole("heading", { name: "仪表盘" }),
		).toBeVisible();
		await expect(page.getByRole("region", { name: "累计计数" })).toBeVisible();
		await expect(page.getByRole("heading", { name: "内容增长", exact: true })).toBeVisible();
		await expect(page.getByRole("heading", { name: "认证活动", exact: true })).toBeVisible();
	});
});
