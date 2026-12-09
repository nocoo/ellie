import { expect, test } from "../../admin/fixtures/admin-base";

interface CensorWord {
	id: number;
	find: string;
}

interface CensorWordListResponse {
	data: CensorWord[];
}

const ADMIN_SMOKE_ROUTES: ReadonlyArray<{ path: string; allowUpstream503?: boolean }> = [
	{ path: "/admin/threads" },
	{ path: "/admin/threads/1" },
	{ path: "/admin/users/3" },
	{ path: "/admin/recent" },
	{ path: "/admin/reports" },
	{ path: "/admin/censor-words" },
	{ path: "/admin/ip-bans" },
	{ path: "/admin/attachments" },
	{ path: "/admin/logs/operations" },
	{ path: "/admin/analytics" },
	{ path: "/admin/settings/general" },
	{ path: "/admin/settings/features" },
	{ path: "/admin/settings/nav-links" },
	{ path: "/admin/settings/friend-links" },
	{ path: "/admin/statistics/recalc" },
	{ path: "/admin/statistics/calibrate" },
	{ path: "/admin/statistics/kv" },
	{ path: "/admin/statistics/memory", allowUpstream503: true },
];

test.describe("Feature: Admin Operational Smoke", () => {
	test("Given I am signed in as admin, When I visit all operational routes and /api/live, Then every route renders with zero uncaught errors", async ({
		page,
		request,
		loginAsAdmin,
	}) => {
		const liveRes = await request.get("/api/live");
		expect(liveRes.status()).toBe(200);
		const liveBody = (await liveRes.json()) as { status?: string };
		expect(liveBody.status).toBeTruthy();

		await loginAsAdmin();

		const pageErrors: string[] = [];
		const serverErrors: string[] = [];
		let allowMemory503 = false;

		page.on("pageerror", (err) => pageErrors.push(err.message));
		page.on("response", (res) => {
			if (res.status() < 500) return;
			if (allowMemory503 && res.status() === 503 && res.url().includes("/api/admin/memory-cache")) {
				return;
			}
			serverErrors.push(`${res.status()} ${res.url()}`);
		});

		for (const route of ADMIN_SMOKE_ROUTES) {
			allowMemory503 = route.allowUpstream503 === true;
			const response = await page.goto(route.path);
			expect(response?.status(), `HTTP status on ${route.path}`).toBeLessThan(400);
			await expect(page).not.toHaveURL(/\/login(\?|$)/);
			await expect(
				page.locator("main h1, main h2").first(),
				`heading on ${route.path}`,
			).toBeVisible({ timeout: 15_000 });
		}

		expect(pageErrors, "uncaught page errors across admin routes").toEqual([]);
		expect(serverErrors, "unexpected 5xx responses across admin routes").toEqual([]);
	});

	test.describe("Censor Words CRUD", () => {
		let createdId: number | null = null;

		test.afterEach(async ({ context, baseURL }) => {
			if (createdId == null) return;
			const id = createdId;
			createdId = null;
			await context.request
				.delete(`/api/admin/censor-words/${id}`, {
					headers: { Origin: baseURL ?? "http://localhost:7032" },
				})
				.catch(() => {});
		});

		test("Given /admin/censor-words, When I add and delete a censor word, Then the rule round-trips through the admin proxy", async ({
			context,
			page,
			loginAsAdmin,
			baseURL,
		}) => {
			await loginAsAdmin();
			await page.goto("/admin/censor-words");
			await expect(
				page.locator("main [data-basalt-surface-root]").getByRole("heading", { name: "敏感词" }),
			).toBeVisible();

			const word = `e2e_censor_${Date.now()}`;
			await page.getByRole("button", { name: "添加敏感词" }).click();
			const dialog = page.getByRole("dialog", { name: "添加敏感词" });
			await expect(dialog).toBeVisible();
			await dialog.locator("#cw-find").fill(word);
			await dialog.getByRole("button", { name: "添加敏感词" }).click();
			await expect(dialog).toBeHidden();
			await expect(page.getByText(word, { exact: true })).toBeVisible();

			const listRes = await context.request.get(
				`/api/admin/censor-words?search=${encodeURIComponent(word)}`,
				{ headers: { Origin: baseURL ?? "http://localhost:7032" } },
			);
			expect(listRes.ok()).toBeTruthy();
			const listBody = (await listRes.json()) as CensorWordListResponse;
			const created = listBody.data.find((w) => w.find === word);
			expect(created).toBeTruthy();
			createdId = created?.id ?? null;

			await page.getByRole("button", { name: `敏感词 ${word} 操作` }).click();
			await page.getByRole("menuitem", { name: "删除" }).click();
			const confirmDialog = page.getByRole("dialog", { name: "删除敏感词" });
			await expect(confirmDialog).toBeVisible();
			await confirmDialog.getByRole("button", { name: "确认" }).click();
			await expect(confirmDialog).toBeHidden();
			await expect(page.getByText(word, { exact: true })).toBeHidden();
			createdId = null;
		});
	});
});
