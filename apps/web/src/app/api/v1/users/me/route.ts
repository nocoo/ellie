import { invalidateDisplayAfterWrite } from "@/lib/display-invalidation";
import { proxyRoute } from "@/lib/forum-route-proxy";

export const PATCH = proxyRoute({
	method: "PATCH",
	path: () => "/api/v1/users/me",
	auth: "patch",
	body: "json",
	onSuccess: () => {
		invalidateDisplayAfterWrite({ forumSummaries: true });
	},
});
