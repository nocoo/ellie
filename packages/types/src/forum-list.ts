import type { HomeStats, HomeUser } from "./home";
import { isReadingBucket, type ReadingBucket } from "./reading";
import type { Forum, ForumThreadType, ForumThreadTypeConfig, Thread } from "./types";
import { isPositiveInt, isRecord, isSha256Hex } from "./validate";

export const FORUM_LIST_CONTEXT_PATH = "/api/v1/forums/context";
export const FORUM_LIST_MAX_BODY_BYTES = 256 * 1024;
export const FORUM_LIST_MAX_LIMIT = 100;
export const FORUM_LIST_MAX_ENTRY_BYTES = 128 * 1024;
export const FORUM_LIST_PAYLOAD_LIMIT_BYTES = 4 * 1024 * 1024;

export interface ForumListContextRequest {
	cachedRead?: string | null;
	forumId: number;
	page: number;
	limit: number;
	typeId: number | null;
	cachedBucket: ReadingBucket | null;
	cachedRevision: string | null;
	includeDisplay: boolean;
	includeStats: boolean;
	includeCount: boolean;
}

export interface ForumListRecommended {
	id: number;
	subject: string;
	authorId: number;
	authorName: string;
	replies: number;
	lastPostAt: number;
	recommendedAt: number;
}

export interface ForumListDisplay {
	forums: Forum[];
	threads: Thread[];
	threadTypes: ForumThreadTypeConfig & { types: ForumThreadType[] };
	recommended: ForumListRecommended[];
}

export interface ForumListSnapshot {
	revision: string;
	display: ForumListDisplay;
}

export interface ForumListContextData {
	readSnapshot?: string | null;
	bucket: ReadingBucket;
	user: HomeUser | null;
	revision: string;
	page: number;
	limit: number;
	typeId: number | null;
	hasNext: boolean;
	announcementCount: number;
	display?: ForumListDisplay;
	stats?: HomeStats;
	count?: number;
}

export type ForumListParseResult =
	| { ok: true; value: ForumListContextRequest }
	| { ok: false; message: string };

const REQUEST_KEYS = [
	"forumId",
	"page",
	"limit",
	"typeId",
	"cachedBucket",
	"cachedRevision",
	"includeDisplay",
	"includeStats",
	"includeCount",
] as const;

export function parseForumListContextRequest(body: unknown): ForumListParseResult {
	const fail = (message: string): ForumListParseResult => ({ ok: false, message });
	if (!isRecord(body)) return fail("Invalid request body");
	if (
		Object.keys(body).some(
			(key) => key !== "cachedRead" && !(REQUEST_KEYS as readonly string[]).includes(key),
		)
	) {
		return fail("Unknown field");
	}
	if (REQUEST_KEYS.some((key) => !Object.hasOwn(body, key))) return fail("Invalid request body");
	if (
		body.cachedRead !== undefined &&
		body.cachedRead !== null &&
		(typeof body.cachedRead !== "string" ||
			new TextEncoder().encode(body.cachedRead).byteLength > 192 * 1024)
	)
		return fail("Invalid cachedRead");
	if (!isPositiveInt(body.forumId)) return fail("Invalid forumId");
	if (!isPositiveInt(body.page)) return fail("Invalid page");
	if (!isPositiveInt(body.limit) || body.limit > FORUM_LIST_MAX_LIMIT) return fail("Invalid limit");
	if (!Number.isSafeInteger((body.page - 1) * body.limit)) return fail("Invalid page");
	if (body.typeId !== null && !isPositiveInt(body.typeId)) return fail("Invalid typeId");
	if (
		body.cachedBucket !== null &&
		(typeof body.cachedBucket !== "string" || !isReadingBucket(body.cachedBucket))
	)
		return fail("Invalid cachedBucket");
	if (body.cachedRevision !== null && !isSha256Hex(body.cachedRevision))
		return fail("Invalid cachedRevision");
	if (
		typeof body.includeDisplay !== "boolean" ||
		typeof body.includeStats !== "boolean" ||
		typeof body.includeCount !== "boolean"
	)
		return fail("Invalid include flag");
	return {
		ok: true,
		value: {
			...(body.cachedRead === undefined ? {} : { cachedRead: body.cachedRead as string | null }),
			forumId: body.forumId,
			page: body.page,
			limit: body.limit,
			typeId: body.typeId,
			cachedBucket: body.cachedBucket,
			cachedRevision: body.cachedRevision,
			includeDisplay: body.includeDisplay,
			includeStats: body.includeStats,
			includeCount: body.includeCount,
		},
	};
}

export function forumListCacheKey(
	bucket: ReadingBucket,
	forumId: number,
	page: number,
	limit: number,
	typeId: number | null,
): string {
	return `forum:${forumId}:bucket:${bucket}:page:${page}:limit:${limit}:type:${typeId ?? "all"}`;
}
