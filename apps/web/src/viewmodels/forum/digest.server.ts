import "server-only";

import type { PaginatedResult } from "@ellie/shared";
import type { Thread } from "@ellie/types";
import { forumApi } from "@/lib/forum-api";
import { getCachedPageSize } from "@/lib/forum-cache";

export interface DigestStats {
	total: number;
	level1: number;
	level2: number;
	level3: number;
}

export interface DigestFilterForum {
	id: number;
	name: string;
	digestCount: number;
}

export interface DigestFilters {
	years: number[];
	forums: DigestFilterForum[];
}

export interface DigestData {
	results: PaginatedResult<Thread>;
	stats: DigestStats;
	filters: DigestFilters;
}

export async function loadDigestList(params: {
	cursor?: string;
	direction?: "forward" | "backward";
	limit?: number;
	forumId?: number;
	level?: number;
	year?: number;
}): Promise<DigestData> {
	const defaultLimit = await getCachedPageSize();
	const limit = params.limit ?? defaultLimit;

	const queryParams: Record<string, string | number | boolean | null | undefined> = {
		limit,
		cursor: params.cursor,
		forumId: params.forumId,
	};
	if (params.level && params.level >= 1 && params.level <= 3) {
		queryParams.level = params.level;
	}
	if (params.year) {
		queryParams.year = params.year;
	}

	const [threadsRes, statsRes, filtersRes] = await Promise.all([
		forumApi.getCursor<Thread>("/api/v1/digest", queryParams),
		forumApi.get<DigestStats>("/api/v1/digest/stats"),
		forumApi.get<DigestFilters>("/api/v1/digest/filters"),
	]);

	return {
		results: {
			items: threadsRes.data,
			nextCursor: threadsRes.meta.nextCursor,
			prevCursor: params.cursor ?? null,
			total: statsRes.data.total,
		},
		stats: statsRes.data,
		filters: filtersRes.data,
	};
}
