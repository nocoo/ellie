import { proxyRoute } from "@/lib/forum-route-proxy";

export const GET = proxyRoute({
	method: "GET",
	path: () => "/api/v1/users/search",
	auth: "none",
});
