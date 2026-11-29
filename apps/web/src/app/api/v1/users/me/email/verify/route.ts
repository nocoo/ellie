import type { EmailVerifyCodeBody } from "@ellie/types";
import { proxyRoute } from "@/lib/forum-route-proxy";

export const POST = proxyRoute({
	method: "POST",
	path: () => "/api/v1/users/me/email/verify",
	body: async (request): Promise<EmailVerifyCodeBody> => {
		const raw = (await request.json()) as Partial<Record<string, unknown>>;
		return {
			email: raw.email as string,
			code: raw.code as string,
		};
	},
});
