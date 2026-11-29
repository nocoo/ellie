import { getDailyStatistics } from "@/lib/daily-statistics";
import { invalidateDisplayAfterWrite, mutationForumId } from "@/lib/display-invalidation";
import { proxyRoute } from "@/lib/forum-route-proxy";

export const POST = proxyRoute({
	method: "POST",
	path: () => "/api/v1/threads",
	body: "json",
	successStatus: 201,
	onSuccess: (result) => {
		const r = result as { data?: { typeId?: number } };
		const forumId = mutationForumId(r);
		getDailyStatistics().optimistic({ kind: "thread", forumId, typeId: r.data?.typeId });
		invalidateDisplayAfterWrite({
			forumId,
			forumSummaries: true,
		});
	},
});
