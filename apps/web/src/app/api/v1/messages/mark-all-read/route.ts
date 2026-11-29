import { proxyRoute } from "@/lib/forum-route-proxy";
import { invalidateUnreadEstimate } from "@/lib/message-unread";

export const POST = proxyRoute({
	method: "POST",
	path: () => "/api/v1/messages/mark-all-read",
	body: "empty",
	onSuccess: () => invalidateUnreadEstimate(),
});
