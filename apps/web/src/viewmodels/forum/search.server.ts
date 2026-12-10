import "server-only";

import type { PaginatedResult } from "@ellie/shared";
import type { Thread } from "@ellie/types";
import { forumApi } from "@/lib/forum-api";

export interface SearchData {
	query: string;
	results: PaginatedResult<Thread>;
	disabled?: boolean;
}

interface SettingsMap {
	"general.search.enabled"?: boolean;
}

async function isSearchEnabled(): Promise<boolean> {
	try {
		const response = await forumApi.get<SettingsMap>("/api/v1/settings", {
			prefix: "general.search",
		});
		return response.data["general.search.enabled"] !== false;
	} catch {
		return true;
	}
}

export async function loadSearchResults(params: {
	query?: string;
	cursor?: string;
	limit?: number;
}): Promise<SearchData> {
	const query = params.query?.trim() ?? "";
	const limit = params.limit ?? 20;

	const enabled = await isSearchEnabled();
	if (!enabled) {
		return {
			query,
			results: { items: [], nextCursor: null, prevCursor: null, total: 0 },
			disabled: true,
		};
	}

	// Empty or too short query: return empty results (UI shows prompt)
	// Note: Worker returns 400 for < 2 chars, but we silently handle it in UI layer
	if (!query || query.length < 2) {
		return {
			query,
			results: { items: [], nextCursor: null, prevCursor: null, total: 0 },
		};
	}

	const response = await forumApi.getCursor<Thread>("/api/v1/search/threads", {
		q: query,
		limit,
		cursor: params.cursor,
	});

	return {
		query,
		results: {
			items: response.data,
			nextCursor: response.meta.nextCursor,
			prevCursor: null,
			total: (response.meta as { total?: number }).total ?? 0,
		},
	};
}
