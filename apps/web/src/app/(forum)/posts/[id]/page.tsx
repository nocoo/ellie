import { parseStrictPositiveId } from "@ellie/shared";
import { notFound, redirect } from "next/navigation";
import { ForumApiError, forumApi } from "@/lib/forum-api";
import { getWorkerJwt } from "@/lib/forum-auth";
import {
	buildLocatedThreadUrl,
	type PostLocateResult,
	resolvePostJumpFallback,
} from "@/lib/post-locate";

interface PostJumpPageProps {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ tid?: string | string[] }>;
}

export default async function PostJumpPage({ params, searchParams }: PostJumpPageProps) {
	const [{ id }, sp] = await Promise.all([params, searchParams]);
	const fallback = resolvePostJumpFallback(sp.tid);
	const postId = parseStrictPositiveId(id);

	if (postId == null) {
		if (fallback) redirect(fallback);
		notFound();
	}

	const jwt = await getWorkerJwt();
	let target: string | null = null;
	try {
		const res = jwt
			? await forumApi.getAuth<PostLocateResult>(`/api/v1/posts/${postId}/locate`, jwt)
			: await forumApi.get<PostLocateResult>(`/api/v1/posts/${postId}/locate`);
		target = buildLocatedThreadUrl(res.data);
	} catch (err) {
		if (err instanceof ForumApiError && (err.status === 404 || err.status === 403)) {
			if (fallback) redirect(fallback);
			notFound();
		}
		throw err;
	}

	redirect(target);
}
