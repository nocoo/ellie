import {
	type BrowserContext,
	test as base,
	type Page,
	request as playwrightRequest,
} from "@playwright/test";

const E2E_TEST_USER = {
	username: "e2etest",
	password: "e2etest123",
};

type CachedState = Awaited<ReturnType<BrowserContext["storageState"]>>;
let cachedState: CachedState | null = null;
let inflight: Promise<CachedState> | null = null;

async function performFormLogin(page: Page, configuredBaseURL?: string): Promise<void> {
	const baseURL = page.url().startsWith("http") ? new URL(page.url()).origin : "";
	const origin = configuredBaseURL || baseURL || "http://localhost:27031";

	const api = await playwrightRequest.newContext({ baseURL: origin });
	try {
		const csrfRes = await api.get("/api/auth/csrf");
		if (!csrfRes.ok()) {
			throw new Error(`csrf fetch failed: ${csrfRes.status()}`);
		}
		const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };

		const signInRes = await api.post("/api/auth/callback/credentials", {
			form: {
				csrfToken,
				username: E2E_TEST_USER.username,
				password: E2E_TEST_USER.password,
				callbackUrl: `${origin}/`,
				json: "true",
			},
			headers: {
				"content-type": "application/x-www-form-urlencoded",
				accept: "application/json",
			},
			maxRedirects: 0,
		});
		const location = signInRes.headers().location ?? "";
		if (signInRes.status() >= 400 || location.includes("error=")) {
			throw new Error(
				`credentials callback failed: status=${signInRes.status()} location=${location}`,
			);
		}

		const state = await api.storageState();
		if (!state.cookies.some((c) => c.name.endsWith("authjs.session-token"))) {
			throw new Error("credentials callback did not set authjs.session-token cookie");
		}
		await page.context().addCookies(state.cookies);
	} finally {
		await api.dispose();
	}

	await page.goto("/");
	await page.waitForLoadState("networkidle");
}

async function ensureCachedState(page: Page, baseURL?: string): Promise<CachedState> {
	if (cachedState) return cachedState;
	if (inflight) return inflight;
	inflight = (async () => {
		await performFormLogin(page, baseURL);
		const state = await page.context().storageState();
		cachedState = state;
		return state;
	})();
	try {
		return await inflight;
	} finally {
		inflight = null;
	}
}

export interface TestFixtures {
	navigateTo: (path: string) => Promise<void>;

	loginAs: (username: string) => Promise<void>;
}

export const test = base.extend<TestFixtures>({
	navigateTo: async ({ page }, use) => {
		const navigateTo = async (path: string) => {
			await page.goto(path);
			await page.waitForLoadState("networkidle");
		};
		await use(navigateTo);
	},

	loginAs: async ({ page, context, baseURL }, use) => {
		const loginAs = async (_username: string) => {
			if (cachedState) {
				await context.addCookies(cachedState.cookies);
				await page.goto("/");
				return;
			}

			try {
				await ensureCachedState(page, baseURL);
			} catch (err) {
				console.warn(
					`[loginAs] cache init failed, falling back to per-test login: ${
						err instanceof Error ? err.message : err
					}`,
				);
				await performFormLogin(page, baseURL);
			}
		};
		await use(loginAs);
	},
});

export { expect } from "@playwright/test";

export async function waitForSkeletonOrContent(
	page: Page,
	skeletonSelector: string,
	contentSelector: string,
	timeout = 10000,
): Promise<void> {
	const skeleton = page.locator(skeletonSelector);
	const content = page.locator(contentSelector);

	await skeleton.or(content).first().waitFor({ timeout });

	if (await skeleton.isVisible()) {
		await content.waitFor({ timeout });
	}
}
