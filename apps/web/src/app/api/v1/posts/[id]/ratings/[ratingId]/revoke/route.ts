import { invalidateDisplayAfterWrite } from "@/lib/display-invalidation";
import { proxyRoute } from "@/lib/forum-route-proxy";

export const POST = proxyRoute<{ id: string; ratingId: string }>({
	method: "POST",
	path: (p) => `/api/v1/posts/${p.id}/ratings/${p.ratingId}/revoke`,
	body: "empty",
	noContent: true,
	onSuccess: () => {
		invalidateDisplayAfterWrite({ threadDetail: { all: true } });
	},
});
