import { parseLegacyPidHash, parseStrictPositiveId } from "@ellie/shared";

export interface PostLocateResult {
	postId: number;
	threadId: number;
	position: number;
	page: number;
}

export type HashPostAction =
	| { type: "none" }
	| {
			type: "scroll";
			postId: number;
			normalizedHash: string;
			needsHashNormalize: boolean;
	  }
	| { type: "locate"; postId: number };

/** Build canonical `/threads/:tid[/:page]#post-:pid` from a located post. */
export function buildLocatedThreadUrl(
	located: Pick<PostLocateResult, "threadId" | "postId" | "page">,
): string {
	const base = `/threads/${located.threadId}`;
	const path = located.page >= 2 ? `${base}/${located.page}` : base;
	return `${path}#post-${located.postId}`;
}

/** Validate optional `?tid=` fallback on `/posts/[id]` strictly as a single positive integer. */
export function resolvePostJumpFallback(tidParam: string | string[] | undefined): string | null {
	if (typeof tidParam !== "string") return null;
	const tid = parseStrictPositiveId(tidParam);
	return tid != null ? `/threads/${tid}` : null;
}

/**
 * Decide what to do for a thread page's URL hash (`#post-NNN` or legacy `#pidNNN`).
 * If the post is rendered on the current page, scroll to it (and normalize `#pidNNN` → `#post-NNN`);
 * otherwise trigger cross-page locate via `/api/v1/posts/:id/locate`.
 */
export function resolveHashPostAction(
	hash: string,
	currentPostIds: ReadonlySet<number>,
): HashPostAction {
	const postId = parseLegacyPidHash(hash);
	if (postId == null) return { type: "none" };
	if (currentPostIds.has(postId)) {
		const normalizedHash = `#post-${postId}`;
		return {
			type: "scroll",
			postId,
			normalizedHash,
			needsHashNormalize: hash !== normalizedHash,
		};
	}
	return { type: "locate", postId };
}

/** Guard against client-side redirect loops when located pathname equals current pathname. */
export function shouldNavigateToLocatedUrl(currentPathname: string, targetUrl: string): boolean {
	const hashIdx = targetUrl.indexOf("#");
	const targetPath = hashIdx >= 0 ? targetUrl.slice(0, hashIdx) : targetUrl;
	return targetPath !== currentPathname;
}
