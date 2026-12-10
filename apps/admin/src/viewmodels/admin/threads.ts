import { apiClient, type PaginatedResponse } from "@/lib/api-client";

export interface Thread {
	id: number;
	subject: string;
	forumId: number;
	authorId: number;
	authorName: string;
	authorAvatarPath: string;
	replies: number;
	views: number;
	sticky: number;
	closed: number;
	digest: number;
	highlight: number;
	lastPostAt: number;
	lastPoster: string;
	lastPosterId: number;
	lastPosterAvatarPath: string;
	createdAt: number;
	typeName: string;
	special: number;
	recommends: number;
	isAuthorFirstThread: boolean;
}

export interface ThreadFilters {
	forumId?: number;
	authorId?: number;
	authorName?: string;
	subject?: string;
	sticky?: number;
	closed?: number;
	digest?: number;
	/**
	 * Exact match against the encoded `highlight` bitmask. Almost never useful
	 * from the UI (real values are 24-bit RGB packs); prefer `highlighted`.
	 */
	highlight?: number;
	highlighted?: 0 | 1 | boolean;
	page?: number;
	limit?: number;
}

export interface ThreadUpdate {
	subject?: string;
	sticky?: number;
	digest?: number;
	closed?: number;
	highlight?: number;
	forumId?: number;
}

export interface DeleteResult {
	deleted: boolean;
	deletedPosts: number;
}

// Batch result contracts mirror the worker exactly so callers don't drift:
//   batchDelete  → { deleted: true, count }
//   batchMove    → { moved: true,   count, forumId }
// `count` reflects rows the worker actually touched (after dedupe + missing
// row drop for delete, after `already in target` skip for move). Don't
// rename to `affected` — that was a stale guess that previously rendered
// `undefined` in the success banner.
export interface BatchDeleteResult {
	deleted: boolean;
	count: number;
}

export interface BatchMoveResult {
	moved: boolean;
	count: number;
	forumId: number;
}

export function buildThreadSearchParams(
	filters: ThreadFilters,
): Record<string, string | number | boolean | undefined | null> {
	let highlighted: string | undefined;
	if (filters.highlighted === true || filters.highlighted === 1) highlighted = "1";
	else if (filters.highlighted === false || filters.highlighted === 0) highlighted = "0";
	return {
		page: filters.page,
		limit: filters.limit,
		forumId: filters.forumId ?? undefined,
		authorId: filters.authorId ?? undefined,
		authorName: filters.authorName || undefined,
		subject: filters.subject || undefined,
		sticky: filters.sticky ?? undefined,
		closed: filters.closed ?? undefined,
		digest: filters.digest ?? undefined,
		highlight: filters.highlight ?? undefined,
		highlighted,
	};
}

export function stickyLabel(level: number): string {
	switch (level) {
		case 1:
			return "版块置顶";
		case 2:
			return "全局置顶";
		case 3:
			return "分类置顶";
		default:
			return "";
	}
}

export function digestLabel(level: number): string {
	switch (level) {
		case 1:
			return "精华 I";
		case 2:
			return "精华 II";
		case 3:
			return "精华 III";
		default:
			return "";
	}
}

// Phase H.2 — list page surfaces forum name per row. The worker returns
// `forumId` only (no denormalised name), so the page fetches the flat forum
// list on mount and resolves names client-side.
//
// Falls back to `#<id>` so the column never renders empty / "undefined" when
// the forum list is still loading or a thread points at a forum that was
// since hidden. Callers can branch on the fallback (it always starts with
// "#") if they want to render a placeholder differently.
export function forumNameById(forums: { id: number; name: string }[], forumId: number): string {
	for (const f of forums) if (f.id === forumId) return f.name;
	return `#${forumId}`;
}

// Phase H.3.1 — admin threads list page persists its filter state to the
// URL so breadcrumbs/links into the page (e.g. forum chip on the detail
// header → `/admin/threads?forumId=5`) actually apply the filter, and so
// back/forward + shareable links don't lose context.
//
// Centralised here as pure functions so the page stays declarative and we
// can unit-test the URL contract without rendering React. The page reads
// from `useSearchParams()` ONCE at mount (initial useState seed) and
// writes via `router.replace` on filter change — no effect loop, no
// re-fetch from URL changes the user just made.
//
// Contract:
//   - `parseThreadsListQuery` reads only the filter keys the list page
//     understands. Unknown keys are ignored. Missing/empty keys map to
//     `""` so the page's filter state shape stays stable.
//   - `buildThreadsListQuery` emits only non-empty filters; the URL stays
//     short and back-button history stays meaningful (no "same URL twice"
//     entries from toggling between empty values).
export type ThreadsListFilters = {
	search: string;
	authorName: string;
	forumId: string;
	sticky: string;
	digest: string;
	closed: string;
	highlighted: string;
};

export const THREADS_LIST_FILTER_KEYS: (keyof ThreadsListFilters)[] = [
	"search",
	"authorName",
	"forumId",
	"sticky",
	"digest",
	"closed",
	"highlighted",
];

export function emptyThreadsListFilters(): ThreadsListFilters {
	return {
		search: "",
		authorName: "",
		forumId: "",
		sticky: "",
		digest: "",
		closed: "",
		highlighted: "",
	};
}

export function parseThreadsListQuery(searchParams: {
	get: (key: string) => string | null;
}): ThreadsListFilters {
	const out = emptyThreadsListFilters();
	for (const key of THREADS_LIST_FILTER_KEYS) {
		const v = searchParams.get(key);
		if (v !== null && v !== "") out[key] = v;
	}
	return out;
}

export function buildThreadsListQuery(
	filters: Partial<ThreadsListFilters>,
): Record<string, string> {
	const out: Record<string, string> = {};
	for (const key of THREADS_LIST_FILTER_KEYS) {
		const v = filters[key];
		if (typeof v === "string" && v !== "") out[key] = v;
	}
	return out;
}

export async function fetchThreads(filters: ThreadFilters): Promise<PaginatedResponse<Thread>> {
	return apiClient.getList<Thread>("/api/admin/threads", buildThreadSearchParams(filters));
}

export async function fetchThread(id: number): Promise<Thread> {
	const res = await apiClient.get<Thread>(`/api/admin/threads/${id}`);
	return res.data;
}

export async function updateThread(id: number, data: ThreadUpdate): Promise<Thread> {
	const res = await apiClient.patch<Thread>(`/api/admin/threads/${id}`, data);
	return res.data;
}

export async function deleteThread(id: number): Promise<DeleteResult> {
	const res = await apiClient.delete<DeleteResult>(`/api/admin/threads/${id}`);
	return res.data;
}

export async function batchDeleteThreads(ids: number[]): Promise<BatchDeleteResult> {
	const res = await apiClient.post<BatchDeleteResult>("/api/admin/threads/batch-delete", { ids });
	return res.data;
}

export async function batchMoveThreads(ids: number[], forumId: number): Promise<BatchMoveResult> {
	const res = await apiClient.post<BatchMoveResult>("/api/admin/threads/batch-move", {
		ids,
		forumId,
	});
	return res.data;
}
