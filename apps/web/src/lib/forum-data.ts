/**
 * Server-only forum data loaders (unwrapped).
 *
 * Phase B note: these are pure async loaders. RSC render-pass dedupe is
 * applied centrally in `lib/forum-cache.ts`, not here. Do not import
 * React `cache()` in this file — the static guard
 * (`tests/unit/architecture/no-adhoc-cache.test.ts`) forbids it.
 */

import "server-only";

import {
	type Forum,
	type ForumVisibility,
	isReadingBucket,
	type ModeratorInfo,
	type ReadingBucket,
} from "@ellie/types";
import type { ForumThreadTypesPublic } from "@/viewmodels/forum/thread-types";
import { forumApi } from "./forum-api";

export async function fetchForumList(): Promise<Forum[]> {
	const { data } = await forumApi.getAll<Forum>("/api/v1/forums");
	return data;
}

export interface ForumStructure {
	forums: Forum[];
	bucket: ReadingBucket | null;
}

export async function fetchForumStructure(jwt: string | null): Promise<ForumStructure> {
	const call = jwt
		? forumApi.getAuth<Forum[]>("/api/v1/forums", jwt, { view: "structure" })
		: forumApi.getAll<Forum>("/api/v1/forums", { view: "structure" });
	const { data, meta } = await call;
	const bucket = ((meta ?? {}) as { bucket?: unknown }).bucket;
	return {
		forums: data,
		bucket: typeof bucket === "string" && isReadingBucket(bucket) ? bucket : null,
	};
}

/** Name chips do not need counters, latest threads or their authors. */
export async function fetchForumNames(): Promise<Pick<Forum, "id" | "name">[]> {
	const { data } = await forumApi.getAll<Pick<Forum, "id" | "name">>("/api/v1/forums", {
		view: "names",
	});
	return data;
}

export interface ForumContext {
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

export interface AncestorItem {
	id: number;
	parentId: number;
	name: string;
}

export interface ForumAncestorsData {
	forum: ForumContext;
	ancestors: AncestorItem[];
}

export async function fetchForumAncestors(forumId: number): Promise<ForumAncestorsData> {
	const { data } = await forumApi.get<ForumAncestorsData>(`/api/v1/forums/${forumId}/ancestors`);
	return data;
}

export async function fetchForumThreadTypes(forumId: number): Promise<ForumThreadTypesPublic> {
	const { data } = await forumApi.get<ForumThreadTypesPublic>(
		`/api/v1/forums/${forumId}/thread-types`,
	);
	return data;
}
