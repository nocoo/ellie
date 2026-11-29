import type { EmailRequestCodeBody } from "@ellie/types";
import { proxyRoute } from "@/lib/forum-route-proxy";

export const POST = proxyRoute({
	method: "POST",
	path: () => "/api/v1/users/me/email/request-code",
	body: async (request): Promise<EmailRequestCodeBody> => {
		const raw = (await request.json()) as Partial<Record<string, unknown>>;
		return {
			email: raw.email as string,
			capToken: typeof raw.capToken === "string" ? raw.capToken : "",
		};
	},
});
