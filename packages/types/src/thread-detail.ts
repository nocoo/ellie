/** Thread detail context transport. Worker owns authority; Web caches display only. */

import type { HomeStats, HomeUser } from "./home";
import type {
	Attachment,
	ForumVisibility,
	ModeratorInfo,
	Post,
	PostComment,
	PublicUser,
	Thread,
} from "./types";
import { isNonNegInt, isPositiveInt, isRecord, isSha256Hex } from "./validate";

export const THREAD_DETAIL_CONTEXT_PATH = "/api/v1/threads/context";
export const THREAD_DETAIL_MAX_BODY_BYTES = 4096;
export const THREAD_DETAIL_MAX_LIMIT = 100;
export const THREAD_DETAIL_COMMENT_MAX_ROWS = 1000;
export const THREAD_DETAIL_COMMENT_MAX_BYTES = 1024 * 1024;

export const THREAD_DETAIL_MESSAGES = {
	invalidBody: "Invalid request body",
	invalidJson: "Invalid JSON",
	invalidContentType: "Invalid content type",
	bodyTooLarge: "Request body too large",
	unknownField: "Unknown field",
	unknownQuery: "Unknown query parameter",
	invalidThreadId: "Invalid threadId",
	invalidLimit: "Invalid limit",
	invalidCursor: "Invalid cursor",
	invalidLast: "Invalid last",
	invalidRevision: "Invalid cachedRevision",
	invalidFlag: "Invalid include flag",
} as const;

const REQUEST_KEYS = [
	"threadId",
	"limit",
	"cursor",
	"last",
	"cachedRevision",
	"includeDisplay",
	"includeStats",
] as const;

/** Matches `ForumContext` in apps/web/src/lib/forum-data.ts. `forum` is null when an ancestor is hidden. */
export interface ThreadForumContext {
	id: number;
	parentId: number;
	name: string;
	status: number;
	visibility: ForumVisibility;
	type: string;
	moderators: string;
	moderatorIds: string;
	moderatorList: ModeratorInfo[];
}

/** Matches `AncestorItem` in apps/web/src/lib/forum-data.ts. */
export interface ThreadAncestor {
	id: number;
	parentId: number;
	name: string;
}

export interface ThreadDetailContextRequest {
	threadId: number;
	limit: number;
	cursor: string | null;
	last: boolean;
	cachedRevision: string | null;
	includeDisplay: boolean;
	includeStats: boolean;
}

export interface ThreadDetailDisplay {
	posts: Post[];
	authors: PublicUser[];
	attachments: Attachment[];
	forum: ThreadForumContext | null;
	ancestors: ThreadAncestor[];
}

export interface ThreadDetailContextData {
	thread: Thread;
	user: HomeUser | null;
	revision: string;
	cacheable: boolean;
	nextCursor: string | null;
	comments: PostComment[] | null;
	commentError?: "load_failed" | "too_large";
	stats?: HomeStats;
	display?: ThreadDetailDisplay;
}

export interface ThreadDetailSnapshot {
	selection: string;
	revision: string;
	display: ThreadDetailDisplay;
}

export type ThreadDetailParseResult =
	| { ok: true; value: ThreadDetailContextRequest }
	| { ok: false; message: string };

/** Canonical snapshot selection. Last-page mode ignores cursor position. */
export function threadDetailSelection(
	threadId: number,
	limit: number,
	cursorPosition: number | null,
	last: boolean,
): string {
	const cursor = last || cursorPosition === null ? "start" : String(cursorPosition);
	return `thread:${threadId}:limit:${limit}:cursor:${cursor}:mode:${last ? "last" : "forward"}`;
}

/** Strict `{ position }` cursor. Rejects extra keys, non-integers, and negatives. */
export function decodeThreadDetailCursor(cursor: string): number | null {
	try {
		const parsed: unknown = JSON.parse(atob(cursor));
		if (!isRecord(parsed)) return null;
		if (Object.keys(parsed).length !== 1 || !Object.hasOwn(parsed, "position")) return null;
		return isNonNegInt(parsed.position) ? parsed.position : null;
	} catch {
		return null;
	}
}

export function parseThreadDetailContextRequest(body: unknown): ThreadDetailParseResult {
	const fail = (message: string): ThreadDetailParseResult => ({ ok: false, message });
	if (!isRecord(body)) return fail(THREAD_DETAIL_MESSAGES.invalidBody);
	if (Object.keys(body).some((key) => !(REQUEST_KEYS as readonly string[]).includes(key))) {
		return fail(THREAD_DETAIL_MESSAGES.unknownField);
	}
	if (REQUEST_KEYS.some((key) => !Object.hasOwn(body, key))) {
		return fail(THREAD_DETAIL_MESSAGES.invalidBody);
	}
	if (!isPositiveInt(body.threadId)) return fail(THREAD_DETAIL_MESSAGES.invalidThreadId);
	if (!isPositiveInt(body.limit) || body.limit > THREAD_DETAIL_MAX_LIMIT) {
		return fail(THREAD_DETAIL_MESSAGES.invalidLimit);
	}
	if (typeof body.last !== "boolean") return fail(THREAD_DETAIL_MESSAGES.invalidLast);
	if (body.cursor !== null && typeof body.cursor !== "string") {
		return fail(THREAD_DETAIL_MESSAGES.invalidCursor);
	}
	if (body.last && body.cursor !== null) return fail(THREAD_DETAIL_MESSAGES.invalidCursor);
	if (typeof body.cursor === "string" && decodeThreadDetailCursor(body.cursor) === null) {
		return fail(THREAD_DETAIL_MESSAGES.invalidCursor);
	}
	if (body.cachedRevision !== null && !isSha256Hex(body.cachedRevision)) {
		return fail(THREAD_DETAIL_MESSAGES.invalidRevision);
	}
	if (typeof body.includeDisplay !== "boolean" || typeof body.includeStats !== "boolean") {
		return fail(THREAD_DETAIL_MESSAGES.invalidFlag);
	}
	return {
		ok: true,
		value: {
			threadId: body.threadId,
			limit: body.limit,
			cursor: body.cursor,
			last: body.last,
			cachedRevision: body.cachedRevision,
			includeDisplay: body.includeDisplay,
			includeStats: body.includeStats,
		},
	};
}
