import { proxyRoute } from "@/lib/forum-route-proxy";
import { invalidateUnreadEstimate } from "@/lib/message-unread";

export const GET = proxyRoute({
	method: "GET",
	path: () => "/api/v1/messages",
	onSuccess: () => invalidateUnreadEstimate(),
});

export const POST = proxyRoute({
	method: "POST",
	path: () => "/api/v1/messages",
	body: "json",
	successStatus: 201,
	onSuccess: async (result) => {
		const receiverId = (result as { data?: { receiverId?: number } })?.data?.receiverId;
		await invalidateUnreadEstimate(receiverId);
	},
});
