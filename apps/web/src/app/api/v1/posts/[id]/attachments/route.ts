import { proxyRoute } from "@/lib/forum-route-proxy";

export const GET = proxyRoute<{ id: string }>({
	method: "GET",
	path: (p) => `/api/v1/posts/${p.id}/attachments`,
	auth: "none",
	query: "none",
});
