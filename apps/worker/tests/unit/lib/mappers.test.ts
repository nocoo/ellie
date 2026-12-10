import { describe, expect, it } from "vitest";
import {
	ANONYMOUS_AUTHOR_NAME,
	enrichThreadsWithUserCache,
	parseModeratorIds,
	projectPublicAttachment,
	shouldUnmaskAnonymous,
	toAttachment,
	toCensorWord,
	toForum,
	toIpBan,
	toPost,
	toPublicUser,
	toThread,
	toUser,
	toUserPostHistoryItem,
} from "../../../src/lib/mappers";
import type { UserMiniProfile } from "../../../src/lib/user-cache";

const baseUserRow = (o: Record<string, unknown> = {}) => ({
	id: 1,
	username: "alice",
	email: "a@b.com",
	avatar_path: "",
	status: 0,
	role: 0,
	reg_date: 0,
	last_login: 0,
	threads: 0,
	posts: 0,
	credits: 0,
	signature: "",
	group_title: "",
	group_stars: 0,
	group_color: "",
	custom_title: "",
	digest_posts: 0,
	ol_time: 0,
	gender: 0,
	birth_year: 0,
	birth_month: 0,
	birth_day: 0,
	reside_province: "",
	reside_city: "",
	graduate_school: "",
	bio: "",
	interest: "",
	qq: "",
	site: "",
	campus: "",
	last_activity: 0,
	email_verified_at: 0,
	email_normalized: "",
	email_changed_at: 0,
	...o,
});

const baseForumRow = (o: Record<string, unknown> = {}) => ({
	id: 1,
	parent_id: 0,
	name: "General",
	description: "",
	icon: "",
	display_order: 0,
	threads: 0,
	posts: 0,
	type: "forum",
	status: 0,
	visibility: "public",
	moderators: "",
	moderator_ids: "",
	last_thread_id: 0,
	last_post_at: 0,
	last_poster: "",
	last_poster_id: 0,
	last_thread_subject: "",
	...o,
});

const baseThreadRow = (o: Record<string, unknown> = {}) => ({
	id: 1,
	forum_id: 10,
	author_id: 100,
	author_name: "alice",
	subject: "Test Thread",
	created_at: 1711540800,
	last_post_at: 1711544400,
	last_poster: "bob",
	last_poster_id: 20,
	replies: 0,
	views: 0,
	closed: 0,
	sticky: 0,
	digest: 0,
	special: 0,
	highlight: 0,
	recommends: 0,
	type_name: "",
	...o,
});

const basePostRow = (o: Record<string, unknown> = {}) => ({
	id: 1,
	thread_id: 10,
	forum_id: 5,
	author_id: 100,
	author_name: "alice",
	content: "Hello",
	created_at: 1711540800,
	is_first: 1,
	position: 1,
	...o,
});

const baseAttachmentRow = (o: Record<string, unknown> = {}) => ({
	id: 1,
	thread_id: 10,
	post_id: 20,
	author_id: 100,
	filename: "photo.jpg",
	file_path: "/attachments/photo.jpg",
	file_size: 54321,
	is_image: 1,
	width: 1024,
	has_thumb: 1,
	downloads: 5,
	created_at: 1711540800,
	...o,
});

const miniProfile = (id: number, username: string): UserMiniProfile => ({
	id,
	username,
	role: 0,
	groupTitle: "",
	groupColor: "",
	groupStars: 0,
});

describe("D1 row mappers", () => {
	describe("toUser & toPublicUser", () => {
		it("maps snake_case D1 row to camelCase User and PublicUser", () => {
			const row = baseUserRow({
				email: "alice@example.com",
				avatar_path: "avatars/abc123.jpg",
				role: 1,
				reg_date: 1711540800,
				last_login: 1711544400,
				threads: 10,
				posts: 50,
				credits: 100,
				group_title: "管理员",
				group_stars: 9,
				group_color: "#FF0000",
				custom_title: "站长",
				digest_posts: 5,
				ol_time: 1000,
				gender: 1,
				birth_year: 1990,
				birth_month: 6,
				birth_day: 15,
				reside_province: "上海",
				reside_city: "杨浦",
				graduate_school: "同济大学",
				bio: "管理员简介",
				interest: "编程",
				qq: "12345678",
				site: "https://example.com",
				campus: "四平路校区",
				last_activity: 1711540800,
				email_verified_at: 1711540900,
				email_normalized: "alice@example.com",
			});

			expect(toUser(row)).toEqual({
				id: 1,
				username: "alice",
				email: "alice@example.com",
				avatarPath: "avatars/abc123.jpg",
				status: 0,
				role: 1,
				regDate: 1711540800,
				lastLogin: 1711544400,
				threads: 10,
				posts: 50,
				credits: 100,
				signature: "",
				groupTitle: "管理员",
				groupStars: 9,
				groupColor: "#FF0000",
				customTitle: "站长",
				digestPosts: 5,
				olTime: 1000,
				gender: 1,
				birthYear: 1990,
				birthMonth: 6,
				birthDay: 15,
				resideProvince: "上海",
				resideCity: "杨浦",
				graduateSchool: "同济大学",
				bio: "管理员简介",
				interest: "编程",
				qq: "12345678",
				site: "https://example.com",
				campus: "四平路校区",
				lastActivity: 1711540800,
				emailVerifiedAt: 1711540900,
				emailNormalized: "alice@example.com",
				emailChangedAt: 0,
				regIp: undefined,
				lastIp: undefined,
				purgedAt: 0,
				purgedBy: 0,
				checkin: null,
			});

			const pub = toPublicUser(row);
			expect(pub.campus).toBe("四平路校区");
			expect(pub.checkin).toBeNull();
			expect(Object.keys(pub)).toHaveLength(30);
		});

		it("strips sensitive fields and enforces field counts & optional IP/campus/checkin", () => {
			const withSecrets = baseUserRow({
				password_hash: "secret_hash",
				password_salt: "secret_salt",
				reg_ip: "192.168.1.1",
				last_ip: "10.0.0.1",
			});
			const user = toUser(withSecrets);
			expect(Object.keys(user)).toHaveLength(40);
			for (const forbidden of ["passwordHash", "passwordSalt", "password_hash", "password_salt"]) {
				expect(forbidden in user).toBe(false);
			}

			const pub = toPublicUser(withSecrets);
			for (const forbidden of [
				"email",
				"status",
				"lastLogin",
				"last_login",
				"passwordHash",
				"password_hash",
			]) {
				expect(forbidden in pub).toBe(false);
			}

			const pubWithIp = toPublicUser(withSecrets, true);
			expect(pubWithIp.regIp).toBe("192.168.1.1");
			expect(pubWithIp.lastIp).toBe("10.0.0.1");
			expect(Object.keys(pubWithIp)).toHaveLength(32);

			const noCampus = baseUserRow();
			delete (noCampus as Record<string, unknown>).campus;
			expect(toUser(noCampus).campus).toBe("");
			expect(toPublicUser(noCampus).campus).toBe("");

			const withCheckin = toPublicUser(
				baseUserRow({
					checkin_total_days: 365,
					checkin_month_days: 28,
					checkin_streak_days: 90,
					checkin_last_checkin_at: 1711612800,
				}),
			);
			expect(withCheckin.checkin).toMatchObject({
				totalDays: 365,
				monthDays: 28,
				streakDays: 90,
				lastCheckinAt: 1711612800,
				level: { level: 9, label: "以坛为家II" },
			});

			for (const extra of [{}, { checkin_total_days: 0 }, { checkin_total_days: null }]) {
				expect(toPublicUser(baseUserRow(extra)).checkin).toBeNull();
			}
			expect(toUser(baseUserRow()).checkin).toBeNull();
		});
	});

	describe("toForum", () => {
		it("maps forum fields, announcement, and threadTypes defaults/booleans", () => {
			const html = '<strong>Hi</strong><img src="https://x/y.png" alt="">';
			const forum = toForum(
				baseForumRow({
					description: "General discussion",
					icon: "icon.png",
					display_order: 1,
					threads: 10,
					posts: 100,
					moderators: "alice, bob",
					last_thread_id: 42,
					last_post_at: 1711540800,
					last_poster: "bob",
					last_thread_subject: "Hello World",
					announcement: html,
					thread_types_enabled: 1,
					thread_types_required: 0,
					thread_types_listable: 1,
					thread_types_prefix: 0,
				}),
			);
			expect(Object.keys(forum)).toHaveLength(22);
			expect(forum).toMatchObject({
				parentId: 0,
				displayOrder: 1,
				moderators: "alice, bob",
				lastThreadId: 42,
				lastPostAt: 1711540800,
				lastPoster: "bob",
				lastThreadSubject: "Hello World",
				announcement: html,
				threadTypes: { enabled: true, required: false, listable: true, prefix: false },
			});

			const legacy = toForum(baseForumRow());
			expect(legacy.announcement).toBe("");
			expect(legacy.threadTypes).toEqual({
				enabled: false,
				required: false,
				listable: false,
				prefix: false,
			});
		});
	});

	describe("toThread", () => {
		it("maps fields, strips post_table_id, and ignores retired first-thread flag", () => {
			const thread = toThread(
				baseThreadRow({
					replies: 5,
					views: 42,
					sticky: 1,
					recommends: 3,
					post_table_id: 5,
					type_name: "求助",
				}),
			);
			expect(Object.keys(thread)).toHaveLength(24);
			expect(thread).toMatchObject({
				forumId: 10,
				authorId: 100,
				authorName: "alice",
				createdAt: 1711540800,
				lastPostAt: 1711544400,
				lastPoster: "bob",
				typeName: "求助",
				anonymousAuthor: 0,
				anonymousLastPoster: 0,
			});
			expect("postTableId" in thread).toBe(false);
			expect("post_table_id" in thread).toBe(false);
			for (const flag of [1, 0, undefined]) {
				expect(toThread(baseThreadRow({ is_author_first_thread: flag })).isAuthorFirstThread).toBe(
					false,
				);
			}
		});

		it.each([
			[
				"masks author for anon viewer",
				{ anonymous_author: 1 },
				undefined,
				0,
				ANONYMOUS_AUTHOR_NAME,
				20,
				"bob",
			],
			[
				"unmasks author for staff",
				{ anonymous_author: 1 },
				{ userId: 999, role: 1 },
				100,
				"alice",
				20,
				"bob",
			],
			[
				"unmasks author for self",
				{ anonymous_author: 1 },
				{ userId: 100, role: 0 },
				100,
				"alice",
				20,
				"bob",
			],
			[
				"masks lastPoster for anon",
				{ anonymous_last_poster: 1 },
				undefined,
				100,
				"alice",
				0,
				ANONYMOUS_AUTHOR_NAME,
			],
			[
				"unmasks lastPoster for self",
				{ anonymous_last_poster: 1 },
				{ userId: 20, role: 0 },
				100,
				"alice",
				20,
				"bob",
			],
			[
				"masks both independently",
				{ anonymous_author: 1, anonymous_last_poster: 1 },
				undefined,
				0,
				ANONYMOUS_AUTHOR_NAME,
				0,
				ANONYMOUS_AUTHOR_NAME,
			],
			["defaults missing flags to 0", {}, undefined, 100, "alice", 20, "bob"],
		])(
			"anonymous masking: %s",
			(_label, overrides, viewer, authorId, authorName, lastPosterId, lastPoster) => {
				const t = toThread(baseThreadRow(overrides), viewer);
				expect({
					authorId: t.authorId,
					authorName: t.authorName,
					lastPosterId: t.lastPosterId,
					lastPoster: t.lastPoster,
				}).toEqual({ authorId, authorName, lastPosterId, lastPoster });
			},
		);
	});

	describe("toPost, shouldUnmaskAnonymous & toUserPostHistoryItem", () => {
		it("maps post fields, isFirst boolean, and default ratingAggregate", () => {
			const first = toPost(basePostRow());
			expect(Object.keys(first)).toHaveLength(12);
			expect(first).toMatchObject({
				threadId: 10,
				forumId: 5,
				authorId: 100,
				authorName: "alice",
				isFirst: true,
				anonymous: 0,
				ratingAggregate: {
					total: 0,
					credits: { count: 0, sum: 0 },
					coins: { count: 0, sum: 0 },
				},
			});
			expect(toPost(basePostRow({ is_first: 0 })).isFirst).toBe(false);
		});

		it.each([
			["anon viewer", 1, undefined, 0, ANONYMOUS_AUTHOR_NAME, 1],
			["other member", 1, { userId: 999, role: 0 }, 0, ANONYMOUS_AUTHOR_NAME, 1],
			["own author", 1, { userId: 100, role: 0 }, 100, "alice", 1],
			["Mod", 1, { userId: 999, role: 3 }, 100, "alice", 1],
			["SuperMod", 1, { userId: 999, role: 2 }, 100, "alice", 1],
			["Admin", 1, { userId: 999, role: 1 }, 100, "alice", 1],
			["non-anonymous", 0, undefined, 100, "alice", 0],
			["missing flag", undefined, undefined, 100, "alice", 0],
			["non-1 truthy normalized to 0", 2, undefined, 100, "alice", 0],
		])("post masking: %s", (_label, anonymous, viewer, authorId, authorName, expectedAnon) => {
			const post = toPost(basePostRow({ anonymous }), undefined, viewer);
			expect({
				authorId: post.authorId,
				authorName: post.authorName,
				anonymous: post.anonymous,
			}).toEqual({ authorId, authorName, anonymous: expectedAnon });
		});

		it.each([
			[null, false],
			[undefined, false],
			[{ userId: 999, role: 3 }, true],
			[{ userId: 100, role: 0 }, true],
			[{ userId: 999, role: 0 }, false],
		])("shouldUnmaskAnonymous(100, %o) === %s", (viewer, expected) => {
			expect(shouldUnmaskAnonymous(100, viewer)).toBe(expected);
		});

		it("masks and unmasks toUserPostHistoryItem", () => {
			const row = {
				...basePostRow({ anonymous: 1, is_first: 0, position: 5 }),
				thread_id_for_link: 10,
				thread_forum_id: 5,
				thread_subject: "History Subject",
				thread_replies: 3,
				thread_views: 50,
				thread_created_at: 1711540000,
				thread_last_post_at: 1711540900,
				thread_closed: 0,
				thread_sticky: 0,
				thread_digest: 0,
				thread_special: 0,
				thread_highlight: 0,
				thread_type_name: "",
			};
			const masked = toUserPostHistoryItem(row);
			expect(masked.post).toMatchObject({
				authorId: 0,
				authorName: ANONYMOUS_AUTHOR_NAME,
				anonymous: 1,
			});
			expect(masked.thread.subject).toBe("History Subject");
			const unmasked = toUserPostHistoryItem(row, { userId: 999, role: 3 });
			expect(unmasked.post).toMatchObject({ authorId: 100, authorName: "alice" });
		});
	});

	describe("toAttachment & projectPublicAttachment", () => {
		it("maps fields, booleans, strips snake_case, and sanitizes URLs", () => {
			const att = toAttachment(baseAttachmentRow());
			expect(Object.keys(att)).toHaveLength(12);
			expect(att).toMatchObject({
				threadId: 10,
				postId: 20,
				authorId: 100,
				filename: "photo.jpg",
				filePath: "/attachments/photo.jpg",
				fileSize: 54321,
				isImage: true,
				hasThumb: true,
				width: 1024,
				downloads: 5,
			});
			for (const k of [
				"thread_id",
				"post_id",
				"author_id",
				"file_path",
				"file_size",
				"is_image",
				"has_thumb",
				"created_at",
			]) {
				expect(k in att).toBe(false);
			}
			expect(toAttachment(baseAttachmentRow({ is_image: 0, has_thumb: 0 }))).toMatchObject({
				isImage: false,
				hasThumb: false,
			});
			expect(
				toAttachment(baseAttachmentRow({ file_path: "https://t.no.mt/attachments/photo.jpg" }))
					.filePath,
			).toBe("/attachments/photo.jpg");
			expect(
				toAttachment(baseAttachmentRow({ file_path: "https://evil.com/malware.exe" })).filePath,
			).toBe("");
			expect(toAttachment(baseAttachmentRow({ file_path: "http://[invalid" })).filePath).toBe("");

			const row = baseAttachmentRow({ file_path: "202003/15/photo.jpg" });
			expect(projectPublicAttachment(row, true)).toMatchObject({
				authorId: 0,
				filePath: "202003/15/photo.jpg",
			});
			expect(
				projectPublicAttachment({ ...row, file_path: "user/100/photo.jpg" }, true),
			).toMatchObject({
				authorId: 0,
				filePath: "user/100/photo.jpg",
			});
			expect(projectPublicAttachment(row, false).authorId).toBe(100);
		});
	});

	describe("parseModeratorIds, toIpBan, toCensorWord & enrichThreadsWithUserCache", () => {
		it.each([
			["", []],
			["1,2,3", [1, 2, 3]],
			["42", [42]],
			["1,abc,3", [1, 3]],
			["1,0,-5,3", [1, 3]],
			[" 1 , 2 , 3 ", [1, 2, 3]],
			["abc,0,-1", []],
		])("parseModeratorIds(%j) -> %j", (input, expected) => {
			expect(parseModeratorIds(input)).toEqual(expected);
		});

		it("maps IpBan and CensorWord rows", () => {
			expect(
				toIpBan({
					id: 1,
					ip: "192.168.1.1",
					admin_id: 10,
					admin_name: "admin",
					reason: "spam",
					expires_at: 1711544400,
					created_at: 1711540800,
				}),
			).toEqual({
				id: 1,
				ip: "192.168.1.1",
				adminId: 10,
				adminName: "admin",
				reason: "spam",
				expiresAt: 1711544400,
				createdAt: 1711540800,
			});
			expect(
				toIpBan({
					id: 2,
					ip: "10.0.0.1",
					admin_id: 5,
					admin_name: "mod",
					reason: "bot",
					expires_at: null,
					created_at: 1711540800,
				}).expiresAt,
			).toBeNull();

			expect(
				toCensorWord({
					id: 1,
					find: "badword",
					replacement: "***",
					action: "ban",
					admin_id: 10,
					admin_name: "admin",
					created_at: 1711540800,
				}),
			).toEqual({
				id: 1,
				find: "badword",
				replacement: "***",
				action: "ban",
				adminId: 10,
				adminName: "admin",
				createdAt: 1711540800,
			});
			expect(
				toCensorWord({
					id: 2,
					find: "heck",
					replacement: "h***",
					action: "replace",
					admin_id: 1,
					admin_name: "mod",
					created_at: 1711540800,
				}).action,
			).toBe("replace");
		});

		it("enriches threads from user cache (full, miss, partial)", () => {
			const base = [
				toThread(
					baseThreadRow({
						author_id: 10,
						last_poster_id: 20,
						author_name: "old_a",
						last_poster: "old_p",
					}),
				),
			];
			expect(
				enrichThreadsWithUserCache(
					base,
					new Map([
						[10, miniProfile(10, "new_a")],
						[20, miniProfile(20, "new_p")],
					]),
				)[0],
			).toMatchObject({ authorName: "new_a", lastPoster: "new_p" });
			expect(enrichThreadsWithUserCache(base, new Map())[0]).toMatchObject({
				authorName: "old_a",
				lastPoster: "old_p",
			});
			expect(
				enrichThreadsWithUserCache(base, new Map([[10, miniProfile(10, "cached_a")]]))[0],
			).toMatchObject({
				authorName: "cached_a",
				lastPoster: "old_p",
			});
		});
	});
});
