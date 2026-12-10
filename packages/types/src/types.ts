import type { UserCheckinSummary } from "./checkin";
import type { PostRatingAggregate } from "./rating";
//
// ─────────────────────────────────────────────────────────────────────────────
// Magic Number Reference (from Discuz X3.4 source code)
// ─────────────────────────────────────────────────────────────────────────────
//
// See docs/03-migration.md for full mapping details.
//
// forums.status:
//   -1 = Placeholder (created for FK integrity, forum deleted)
//    0 = Hidden (disabled, not shown in forum list)
//    1 = Normal (active forum)
//    2 = Paused (temporarily closed for posting)
//    3 = QQGroup (special type for QQ group integration)
//
// forums.type:
//   "group" = Category/group header
//   "forum" = Normal forum board
//   "sub"   = Sub-forum
//
// threads.sticky (DZ: displayorder):
//   -99 = Placeholder (created for FK integrity, thread deleted)
//    -4 = Draft (saved but not published)
//    -3 = Ignored/hidden (manually hidden by moderator)
//    -2 = Moderating/pending review
//    -1 = In recycle bin
//     0 = Normal (no sticky)
//     1 = Forum-level sticky
//     2 = Global sticky (all forums)
//     3 = Category-level sticky
//
// threads.closed:
//    0 = Open for replies
//    1 = Closed (locked)
//   >1 = Merged into thread with tid=closed value
//
// threads.digest (精华级别):
//    0 = Not digest
//    1 = Digest level 1 (★)
//    2 = Digest level 2 (★★)
//    3 = Digest level 3 (★★★)
//
// posts.invisible:
//   -5 = Deleted (by user, soft delete)
//   -3 = Draft (saved but not published)
//   -2 = Awaiting moderator review
//   -1 = Deleted (by moderator)
//    0 = Visible (normal post)
//    1 = Pending review (awaiting approval)
//
// users.role (DZ: adminid):
//   -1 = Special/system account (DZ extended value)
//    0 = Regular user
//    1 = Admin (full system admin)
//    2 = Super moderator (global mod powers)
//    3 = Forum moderator
//    7 = Special admin (DZ extended value, unclear meaning)
//
// users.status:
//   -3 = Placeholder (created for FK integrity, user deleted)
//   -2 = Archived (historical data, no login)
//   -1 = Banned (account disabled)
//    0 = Active (normal account)
//
// users.gender:
//    0 = Unset/unknown
//    1 = Male
//    2 = Female
//
// ─────────────────────────────────────────────────────────────────────────────

export enum UserRole {
	User = 0,
	Admin = 1,
	SuperMod = 2,
	Mod = 3,
}

/**
 * User account status — see Doc02 §6.1 (legacy: -1=Banned, -2=Archived).
 *
 * Placeholder (-3) is used for FK integrity when the original user was deleted.
 *
 * D4 Tombstone (-99): user has been "彻底清除" (admin purge). PII is wiped,
 * username is replaced with a `[已删除#<id>]` marker, all of the user's
 * threads/posts/messages have been deleted. The row is kept so that FK
 * references from collateral content + audit logs stay intact.
 */
export enum UserStatus {
	Tombstone = -99,
	Placeholder = -3,
	Archived = -2,
	Banned = -1,
	Active = 0,
}

export enum StickyLevel {
	Placeholder = -99,
	Draft = -4,
	Ignored = -3,
	Moderating = -2,
	RecycleBin = -1,
	None = 0,
	Forum = 1,
	Global = 2,
	Category = 3,
}

export enum ForumType {
	Group = "group",
	Forum = "forum",
	Sub = "sub",
}

export enum Gender {
	Unset = 0,
	Male = 1,
	Female = 2,
}

export interface PublicUser {
	id: number;
	username: string;
	avatarPath: string;
	role: UserRole;
	regDate: number;
	threads: number;
	posts: number;
	credits: number;
	coins: number;
	signature: string;
	groupTitle: string;
	groupStars: number;
	groupColor: string;
	customTitle: string;
	digestPosts: number;
	olTime: number;
	lastActivity: number;
	gender: number;
	birthYear: number;
	birthMonth: number;
	birthDay: number;
	resideProvince: string;
	resideCity: string;
	graduateSchool: string;
	bio: string;
	interest: string;
	qq: string;
	site: string;
	campus: string;
	/** Daily check-in summary. `null` when the user has never checked in. */
	checkin: UserCheckinSummary | null;
	regIp?: string;
	lastIp?: string;
}

export interface User {
	id: number;
	username: string;
	email: string;
	avatarPath: string;
	status: UserStatus;
	role: UserRole;
	regDate: number;
	lastLogin: number;
	threads: number;
	posts: number;
	credits: number;
	coins: number;
	signature: string;
	groupTitle: string;
	groupStars: number;
	groupColor: string;
	customTitle: string;
	digestPosts: number;
	olTime: number;
	gender: number;
	birthYear: number;
	birthMonth: number;
	birthDay: number;
	resideProvince: string;
	resideCity: string;
	graduateSchool: string;
	bio: string;
	interest: string;
	qq: string;
	site: string;
	campus: string;
	/** Daily check-in summary. `null` when the user has never checked in. */
	checkin: UserCheckinSummary | null;
	lastActivity: number;
	/**
	 * Email verification state — see docs/17-email-verification.md §3, §6.1.
	 * 0 = unverified (sentinel). > 0 = unix seconds at the moment of verification.
	 */
	emailVerifiedAt: number;
	/** Lowercased + trimmed snapshot of `email`. Empty for legacy rows. */
	emailNormalized: string;
	/** Unix seconds of the last successful email change while unverified. 0 if never. */
	emailChangedAt: number;
	regIp?: string;
	lastIp?: string;
	purgedAt: number;
	/** Admin user id who issued the purge. 0 if never purged. */
	purgedBy: number;
	messagesCount?: number;
	attachmentsCount?: number;
}

export interface ModeratorInfo {
	id: number;
	name: string;
}

export type ForumVisibility = "public" | "members" | "staff" | "admin";

export interface ForumThreadTypeConfig {
	enabled: boolean;
	required: boolean;
	listable: boolean;
	prefix: boolean;
}

/**
 * Public DTO for one row of `forum_thread_types` (a 主题分类).
 *
 * `id` is the D1 SYNTHETIC global id minted by 0039 — what threads.type_id
 * stores and what every public API (list filter, post create body) takes.
 * The Discuz-local `source_typeid` is admin/debug-only and intentionally
 * NOT exposed here.
 *
 * Tombstone rows (enabled=false) appear so the web can render historical
 * thread badges; create/required validation accepts only enabled rows.
 */
export interface ForumThreadType {
	id: number;
	name: string;
	displayOrder: number;
	icon: string;
	enabled: boolean;
	moderatorOnly: boolean;
}

export interface Forum {
	id: number;
	parentId: number;
	name: string;
	description: string;
	/**
	 * Long-form HTML announcement shown in the forum-page top card below
	 * `description`. Set by forum moderators / SuperMod / Admin via the
	 * web edit dialog; **server-side sanitized** before write. Empty
	 * string means "no announcement card" — UI hides the section.
	 *
	 * Restored from legacy Discuz `pre_forum_forumfield.rules`; see
	 * migration 0044 for column semantics and allowlist rules.
	 */
	announcement: string;
	icon: string;
	displayOrder: number;
	threads: number;
	posts: number;
	type: ForumType;
	status: number;
	visibility: ForumVisibility;
	moderators: string;
	moderatorList: ModeratorInfo[];
	todayThreads: number;
	lastThreadId: number;
	lastPostAt: number;
	lastPoster: string;
	lastPosterId: number;
	lastPosterAvatarPath: string;
	lastThreadSubject: string;
	threadTypes: ForumThreadTypeConfig;
}

export interface Thread {
	id: number;
	forumId: number;
	authorId: number;
	authorName: string;
	authorAvatarPath: string;
	subject: string;
	createdAt: number;
	lastPostAt: number;
	lastPoster: string;
	lastPosterId: number;
	lastPosterAvatarPath: string;
	replies: number;
	views: number;
	closed: number;
	sticky: StickyLevel;
	digest: number;
	special: number;
	highlight: number;
	recommends: number;
	typeName: string;
	anonymousAuthor?: number;
	anonymousLastPoster?: number;
	isAuthorFirstThread: boolean;
	/**
	 * True when this thread appears in its forum's `forum_recommended_threads`
	 * allowlist (migration 0045). Drives the "已推荐 / 推荐" toggle label on
	 * the thread-detail mod menu. Populated by `thread.getById` via an
	 * `EXISTS` probe on the composite PK; list-view payloads do not carry
	 * this field (it is not part of the forum-page thread list).
	 */
	isRecommended: boolean;
	moderationStatus?: "pending_review";
}

export interface Post {
	id: number;
	threadId: number;
	forumId: number;
	authorId: number;
	authorName: string;
	authorAvatarPath: string;
	content: string;
	createdAt: number;
	isFirst: boolean;
	position: number;
	/**
	 * Per-post per-dimension rating aggregate (docs/22 §6.3). Always present;
	 * posts with no ratings carry a zero-state aggregate so the UI never has
	 * to null-check this field.
	 */
	ratingAggregate: PostRatingAggregate;
	/**
	 * Anonymous posting flag — Discuz `pre_forum_post.anonymous`. 1 means the
	 * author chose to post anonymously; the API serializer hides authorId /
	 * authorName from non-staff, non-author viewers. The flag itself is always
	 * surfaced so the frontend can render an "匿名" badge and avoid linking
	 * to a user profile.
	 */
	anonymous?: number;
}

export interface PostThreadSummary {
	id: number;
	forumId: number;
	subject: string;
	replies: number;
	views: number;
	createdAt: number;
	lastPostAt: number;
	closed: number;
	sticky: StickyLevel;
	digest: number;
	special: number;
	highlight: number;
	typeName: string;
}

export interface UserPostHistoryItem {
	post: Post;
	thread: PostThreadSummary;
}

export interface Attachment {
	id: number;
	threadId: number;
	postId: number;
	authorId: number;
	filename: string;
	filePath: string;
	fileSize: number;
	isImage: boolean;
	width: number;
	hasThumb: boolean;
	downloads: number;
	createdAt: number;
}

export interface IpBan {
	id: number;
	ip: string;
	adminId: number;
	adminName: string;
	reason: string;
	expiresAt: number | null;
	createdAt: number;
}

export interface CensorWord {
	id: number;
	find: string;
	replacement: string;
	action: "ban" | "replace";
	adminId: number;
	adminName: string;
	createdAt: number;
}

export interface PostComment {
	id: number;
	threadId: number;
	postId: number;
	authorId: number;
	authorName: string;
	authorAvatarPath: string;
	content: string;
	score: number;
	replyPostId: number;
	createdAt: number;
}
