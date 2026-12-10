import "server-only";

import { headers } from "next/headers";
import { cache } from "react";
import { resolveThreadPostCursor } from "@/viewmodels/forum/thread-list";
import {
	type ForumAncestorsData,
	fetchForumAncestors,
	fetchForumNames,
	fetchForumStructure,
	fetchForumThreadTypes,
} from "./forum-data";
import { FORUM_LIST_LOCATION_HEADER, parseForumListLocation } from "./forum-list-location";
import { loadForumListContext } from "./forum-list-reading";
import { type ForumSettings, parseForumSettings } from "./forum-settings";
import { loadHomeContext } from "./home-reading";
import { getMemoryRuntime } from "./memory-runtime";
import { getPublicSettings, type SettingsMap } from "./public-settings";
import { parseThreadLocation, THREAD_LOCATION_HEADER } from "./thread-location";
import { loadThreadContext } from "./thread-reading";

export const getCachedHomeContext = cache(loadHomeContext);
export const getCachedForumListContext = cache(async () => {
	const location = parseForumListLocation((await headers()).get(FORUM_LIST_LOCATION_HEADER));
	if (!location) throw new Error("Invalid forum list location");
	const settings = await getCachedForumSettings();
	const limit =
		Number.isSafeInteger(settings.pageSize) && settings.pageSize > 0
			? Math.min(settings.pageSize, 100)
			: 20;
	return loadForumListContext({ ...location, limit });
});

export const getCachedThreadContext = cache(async () => {
	const location = parseThreadLocation((await headers()).get(THREAD_LOCATION_HEADER));
	if (!location) throw new Error("Invalid thread location");
	const limit = await getCachedPostsPerPage();
	const { cursor, isLastPage } = resolveThreadPostCursor(location, limit);
	return loadThreadContext({
		threadId: location.threadId,
		limit,
		cursor: cursor ?? null,
		last: isLastPage,
	});
});

export const getCachedForumStructure = cache(fetchForumStructure);
export const getCachedForumNames = cache(fetchForumNames);
export const getCachedForumAncestors = cache(fetchForumAncestors);
export const getCachedForumThreadTypes = cache(fetchForumThreadTypes);

export const getCachedPublicSettings = cache(getPublicSettings);
export const getCachedForumSettings = cache(async () => {
	try {
		return parseForumSettings(await getCachedPublicSettings());
	} catch {
		// A failed fetch is never cached; defaults apply only to this render.
		return parseForumSettings({});
	}
});

export async function getCachedPageSize(): Promise<number> {
	const settings = await getCachedForumSettings();
	return settings.pageSize;
}

export async function getCachedPostsPerPage(): Promise<number> {
	const settings = await getCachedForumSettings();
	return Number.isSafeInteger(settings.postsPerPage) && settings.postsPerPage > 0
		? Math.min(settings.postsPerPage, 100)
		: 20;
}

export const recordThreadView = cache((threadId: number) => {
	getMemoryRuntime().recordView(threadId);
});

export type { AncestorItem, ForumContext } from "./forum-data";
// Re-export the data shape types so callers don't need to import the
// underlying loader modules.
export type { ForumAncestorsData, ForumSettings, SettingsMap };
