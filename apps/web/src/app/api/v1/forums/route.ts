import { proxyRoute } from "@/lib/forum-route-proxy";

export const GET = proxyRoute({
	method: "GET",
	path: () => "/api/v1/forums",
	auth: "optional",
	query: "none",
	getAllOnPublic: true,
});
