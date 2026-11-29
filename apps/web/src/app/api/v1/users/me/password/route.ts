import { proxyRoute } from "@/lib/forum-route-proxy";

export const POST = proxyRoute({
	method: "POST",
	path: () => "/api/v1/users/me/password",
	body: "json",
});
