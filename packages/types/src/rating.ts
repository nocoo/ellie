// rating.ts — Post rating (评分) shared types and limit constants
//
// Restores Discuz `pre_forum_ratelog` semantics in the new system:
//   * Per-post rating events transferring `credits` (extcredits1) or
//     `coins` (extcredits2) from rater → post author.
//   * `dupkarmarate=0` — one active rating per (rater, post, dimension).
//   * Soft revoke via `revoked_at` / `revoked_by` so quota auto-refunds.
//
// See docs/22-post-rating.md §4, §5.1, §6 for the full spec. Constants
// are intentionally hardcoded for the MVP (decision #1 in §1); a future
// `settings`-backed override is out of scope.

import { UserRole } from "./types";

/**
 * Rating dimension — matches Discuz extcredits ids verbatim so the ETL
 * can copy `pre_forum_ratelog.extcredits` straight into `dimension`.
 *
 *   1 = 积分 (credits / extcredits1)
 *   2 = 同钱 (coins / extcredits2)
 */
export enum RatingDimension {
	Credits = 1,
	Coins = 2,
}

export type RatingDimensionKey = "credits" | "coins";

export const RATING_DIMENSION_KEYS: readonly RatingDimensionKey[] = ["credits", "coins"] as const;

export function ratingDimensionToKey(dim: RatingDimension): RatingDimensionKey {
	return dim === RatingDimension.Credits ? "credits" : "coins";
}

export function ratingKeyToDimension(key: RatingDimensionKey): RatingDimension {
	return key === "credits" ? RatingDimension.Credits : RatingDimension.Coins;
}

export const RATING_LIMITS = {
	coins: {
		perDay: 5200,
		perVoteMax: 100,
		perVoteMin: 1,
	},
	credits: {
		perVoteMax: 50,
		perVoteMin: 1,
		perDay: {
			[UserRole.Mod]: 100,
			[UserRole.SuperMod]: 200,
			[UserRole.Admin]: 200,
		} as Record<UserRole, number>,
	},
} as const;

/** Hard limit on `reason` length after trim+censor — matches Discuz `char(40)`. */
export const RATING_REASON_MAX_LENGTH = 40;

export const RATING_QUOTA_WINDOW_SECONDS = 24 * 60 * 60;

/**
 * Resolve the rolling-24h cap for a role+dimension pair.
 *
 * Returns 0 when the role is not permitted to rate that dimension — the
 * caller MUST short-circuit on a permission check first; this function
 * is intentionally not a permission gate, just a quota lookup.
 */
export function getRatingPerDayCap(role: UserRole, dimension: RatingDimension): number {
	if (dimension === RatingDimension.Coins) {
		return RATING_LIMITS.coins.perDay;
	}
	const map = RATING_LIMITS.credits.perDay;
	return map[role] ?? 0;
}

export function getRatingPerVoteBounds(dimension: RatingDimension): { min: number; max: number } {
	if (dimension === RatingDimension.Coins) {
		return { min: RATING_LIMITS.coins.perVoteMin, max: RATING_LIMITS.coins.perVoteMax };
	}
	return { min: RATING_LIMITS.credits.perVoteMin, max: RATING_LIMITS.credits.perVoteMax };
}

export function canRateDimension(role: UserRole, dimension: RatingDimension): boolean {
	if (dimension === RatingDimension.Coins) {
		return (
			role === UserRole.User ||
			role === UserRole.Mod ||
			role === UserRole.SuperMod ||
			role === UserRole.Admin
		);
	}
	return role === UserRole.Mod || role === UserRole.SuperMod || role === UserRole.Admin;
}

export function canRevokeRating(role: UserRole): boolean {
	return role === UserRole.Admin || role === UserRole.SuperMod;
}

export interface PostRatingRow {
	id: number;
	postId: number;
	threadId: number;
	raterId: number;
	raterName: string;
	dimension: RatingDimensionKey;
	score: number;
	reason: string;
	createdAt: number;
	revokedAt: number;
	canRevoke: boolean;
}

export interface PostRatingDimensionAggregate {
	count: number;
	sum: number;
}

export interface PostRatingAggregate {
	total: number;
	credits: PostRatingDimensionAggregate;
	coins: PostRatingDimensionAggregate;
}

export interface PostRatingsResponse {
	postId: number;
	threadId: number;
	aggregate: PostRatingAggregate;
	items: PostRatingRow[];
}

export interface CreatePostRatingRequest {
	dimension: RatingDimensionKey;
	score: number;
	reason: string;
	notifyAuthor: boolean;
}

export interface CreatePostRatingResponse {
	rating: PostRatingRow;
	aggregate: PostRatingAggregate;
}

export const EMPTY_RATING_AGGREGATE: PostRatingAggregate = {
	total: 0,
	credits: { count: 0, sum: 0 },
	coins: { count: 0, sum: 0 },
};
