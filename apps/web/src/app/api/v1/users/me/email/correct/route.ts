import { proxyRoute } from "@/lib/forum-route-proxy";

export const POST = proxyRoute({
	method: "POST",
	path: () => "/api/v1/users/me/email/correct",
	body: async (request) => {
		const raw = (await request.json()) as Partial<Record<string, unknown>>;
		return { email: raw.email as string };
	},
});
