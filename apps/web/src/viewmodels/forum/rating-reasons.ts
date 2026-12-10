import type {
	CreatePostRatingRequest,
	CreatePostRatingResponse,
	PostRatingsResponse,
	RatingDimensionKey,
} from "@ellie/types";
import { ApiError, apiClient } from "@/lib/api-client";

export const RATING_REASONS_BY_DIMENSION: Record<RatingDimensionKey, readonly string[]> = {
	coins: ["热心助人", "优秀文章", "内容详实", "鼓励原创", "有理有据"] as const,
	credits: ["内容优秀", "精华推荐", "违规扣分", "灌水", "重复发帖"] as const,
};

export const RATING_SCORE_PRESETS: Record<RatingDimensionKey, readonly number[]> = {
	coins: [1, 2, 3, 5, 10, -1, -2, -5, -10],
	credits: [10, 20, 50, -10, -20, -50],
};

export async function submitPostRating(
	postId: number,
	body: CreatePostRatingRequest,
): Promise<CreatePostRatingResponse> {
	const result = await apiClient.post<CreatePostRatingResponse>(
		`/api/v1/posts/${postId}/rate`,
		body,
	);
	return result.data;
}

export async function fetchPostRatings(postId: number): Promise<PostRatingsResponse> {
	const result = await apiClient.get<PostRatingsResponse>(`/api/v1/posts/${postId}/ratings`);
	return result.data;
}

export async function revokePostRating(postId: number, ratingId: number): Promise<void> {
	await apiClient.post<unknown>(`/api/v1/posts/${postId}/ratings/${ratingId}/revoke`);
}

export { ApiError };
