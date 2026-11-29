import { proxyRoute } from "@/lib/forum-route-proxy";
import { invalidateUnreadEstimate } from "@/lib/message-unread";

export const GET = proxyRoute<{ id: string }>({
	method: "GET",
	path: (p) => `/api/v1/messages/${p.id}`,
	query: "none",
	onSuccess: () => invalidateUnreadEstimate(),
});

export const DELETE = proxyRoute<{ id: string }>({
	method: "DELETE",
	path: (p) => `/api/v1/messages/${p.id}`,
	body: "none",
	onSuccess: () => invalidateUnreadEstimate(),
});
