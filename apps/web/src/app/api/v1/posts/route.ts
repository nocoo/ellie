import { getDailyStatistics } from "@/lib/daily-statistics";
import {
	invalidateDisplayAfterWrite,
	mutationForumId,
	mutationThreadId,
} from "@/lib/display-invalidation";
import { proxyRoute } from "@/lib/forum-route-proxy";

export const POST = proxyRoute({
	method: "POST",
	path: () => "/api/v1/posts",
	body: "json",
	successStatus: 201,
	onSuccess: (result) => {
		const r = result as { data?: unknown; meta?: Record<string, unknown> };
		const forumId = mutationForumId(r);
		getDailyStatistics().optimistic({ kind: "post", forumId });
		const sticky = r?.meta && "threadSticky" in r.meta ? r.meta.threadSticky : null;
		const threadId = mutationThreadId(r);
		invalidateDisplayAfterWrite({
			forumId,
			forumIds: forumId && (sticky === 0 || sticky === 1) ? [forumId] : [],
			threadDetail: threadId != null ? { threadId } : undefined,
			forumSummaries: true,
		});
	},
});
