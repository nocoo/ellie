import { describe, expect, it, vi } from "vitest";
import {
	ban,
	batchFetch,
	batchRecalcCounters,
	batchRole,
	batchStatus,
	getById,
	list,
	listStaff,
	nuke,
	purge,
	recalcCounters,
	unban,
	update,
} from "../../../../src/handlers/admin/user";
import {
	createAdminRequest,
	createMockDb,
	createMockKV,
	createMockR2,
	makeD1UserRow as makeBaseD1UserRow,
	makeEnv,
} from "../../../helpers";

const USER_EXTRA_DEFAULTS: Record<string, unknown> = {
	...Object.fromEntries(
		"coins,group_stars,digest_posts,ol_time,gender,birth_year,birth_month,birth_day,last_activity,email_verified_at,email_changed_at,purged_at,purged_by"
			.split(",")
			.map((k) => [k, 0]),
	),
	...Object.fromEntries(
		"signature,group_title,group_color,custom_title,reside_province,reside_city,graduate_school,bio,interest,qq,site,campus,email_normalized,reg_ip,last_ip"
			.split(",")
			.map((k) => [k, ""]),
	),
};
const uRow = (o?: Record<string, unknown>) => makeBaseD1UserRow({ ...USER_EXTRA_DEFAULTS, ...o });

const BASE = "/api/admin/users";
const S = {
	all: "SELECT * FROM users",
	byId: "SELECT * FROM users WHERE id",
	byUsername: "SELECT id FROM users WHERE username",
	byEmailNorm: "SELECT id FROM users WHERE email_normalized",
	proj: "SELECT id, username",
	state: "SELECT id, status, role FROM users WHERE id",
	idStatus: "SELECT id, status FROM users WHERE id",
	purgeRow: "SELECT id, username, status, role, avatar_path FROM users",
	ownedThr: "SELECT id, forum_id, digest, sticky FROM threads WHERE author_id",
	postsJoin: "SELECT p.id, p.thread_id, p.forum_id, p.author_id",
	cntForumPosts: "SELECT forum_id, COUNT(*) as cnt FROM posts",
	cntThrPosts: "SELECT thread_id, COUNT(*) as cnt FROM posts",
	cntComments: "SELECT COUNT(DISTINCT id) as cnt FROM post_comments",
	cntAtts: "SELECT COUNT(DISTINCT id) as cnt FROM attachments",
	cntMsgs: "SELECT COUNT(*) as cnt FROM messages",
	attFiles: "SELECT DISTINCT file_path, post_id FROM attachments",
	idIn: "SELECT id FROM users WHERE id IN",
	allIn: "SELECT * FROM users WHERE id IN",
	uThrIn: "SELECT author_id, COUNT(*) as cnt FROM threads WHERE author_id IN",
	uPostIn: "SELECT author_id, COUNT(*) as cnt FROM posts WHERE author_id IN",
	uDigIn: "SELECT author_id, COUNT(*) as cnt FROM threads WHERE author_id IN (?,?) AND digest",
} as const;

describe("admin user handlers", () => {
	const envOf = (db: D1Database) => makeEnv({ DB: db });
	const dbOf = (firstResults?: Record<string, unknown>, allResults?: Record<string, unknown[]>) =>
		createMockDb({ firstResults, allResults });
	const req = (m: string, p = "", b?: unknown) => createAdminRequest(m, `${BASE}${p}`, b);
	const rawReq = (m: string, p: string, body?: string, extra?: Record<string, string>) =>
		new Request(`https://api.example.com${BASE}${p}`, {
			method: m,
			headers: { "X-API-Key": "test-api-key", ...extra },
			...(body !== undefined ? { body } : {}),
		});
	const actorReq = (m: string, p: string, b?: unknown) =>
		rawReq(m, p, b !== undefined ? JSON.stringify(b) : undefined, {
			"Content-Type": "application/json",
			"X-Admin-Actor-Email": "alice@example.com",
			"X-Admin-Actor-Name": "Alice",
			"CF-Connecting-IP": "1.2.3.4",
		});
	const auditOf = (calls: { sql: string; params: unknown[] }[]) =>
		calls.find((c) => c.sql.includes("INSERT INTO admin_logs"));
	const okData = async (res: Response) => {
		expect(res.status).toBe(200);
		return (await res.json()).data;
	};
	const expectErr = async (
		res: Response,
		status: number,
		exp?: { code?: string; msg?: string },
	) => {
		expect(res.status).toBe(status);
		if (!exp) return;
		const body = await res.json();
		if (exp.code) expect(body.error.code).toBe(exp.code);
		if (exp.msg) expect(body.error.details.message).toBe(exp.msg);
	};

	const activeUser = { [S.state]: { id: 42, status: 0, role: 0 } };
	const makePosts = (n: number, split: number) =>
		Array.from({ length: n }, (_, i) => ({
			id: i + 1,
			thread_id: i < split ? 10 : 20,
			forum_id: 1,
			author_id: 42,
		}));

	it.each(["1", "0"])("derives avatar presence filter %s only from avatar_path", async (value) => {
		const { db, calls } = dbOf({ "SELECT COUNT": { total: 0 } });
		await okData(await list(req("GET", `?hasAvatar=${value}`), envOf(db)));
		const sql = calls.find((c) => c.sql.includes("COUNT"))?.sql;
		expect(sql).toContain(value === "1" ? "avatar_path != ''" : "avatar_path = ''");
		expect(sql).not.toContain("has_avatar");
	});

	describe("list", () => {
		const noFanOut = (calls: { sql: string }[]) =>
			calls.every((c) => !/FROM\s+(messages|attachments|posts|threads)\b/i.test(c.sql));

		it("paginates users, projects avatarPath, and uses maintained counters without fan-out", async () => {
			const { db, calls } = dbOf(
				{ "SELECT COUNT": { total: 2 } },
				{
					[S.all]: [
						uRow({
							id: 1,
							avatar: "x.png",
							avatar_path: "avatars/u1.jpg",
							threads: 4,
							posts: 8,
							digest_posts: 2,
						}),
						uRow({ id: 2 }),
					],
				},
			);
			const res = await list(req("GET", "?page=1&limit=20"), envOf(db));
			const body = await res.json();
			expect(res.status).toBe(200);
			expect(body.data).toHaveLength(2);
			expect(body.meta.total).toBe(2);
			expect(body.data[0]).toMatchObject({
				id: 1,
				avatarPath: "avatars/u1.jpg",
				threads: 4,
				posts: 8,
				digestPosts: 2,
			});
			expect(body.data[0]).not.toHaveProperty("messagesCount");
			expect(body.data[0]).not.toHaveProperty("attachmentsCount");
			expect(calls).toHaveLength(2);
			expect(calls.some((c) => c.sql.includes("avatar_path"))).toBe(true);
			expect(noFanOut(calls)).toBe(true);
		});

		it.each([
			[
				"filtered list",
				"?username=foo&page=1&limit=20",
				[uRow({ id: 100 }), uRow({ id: 200 })],
				2,
				["foo%"],
			],
			["empty page", "?page=1&limit=20", [], 0, []],
		])("%s issues 2 queries with no related-table fan-out", async (_l, q, rows, total, params) => {
			const { db, calls } = dbOf({ "SELECT COUNT": { total } }, { [S.all]: rows });
			expect(await okData(await list(req("GET", q), envOf(db)))).toHaveLength(rows.length);
			expect(calls).toHaveLength(2);
			expect(noFanOut(calls)).toBe(true);
			expect(calls.find((c) => c.sql.includes("COUNT(*)"))?.params).toEqual(params);
		});

		it.each([
			["username prefix", "username=alice", "username LIKE", "alice%"],
			["normalized email", "email=test@example.com", "email_normalized =", "test@example.com"],
			["status", "status=-1", "status =", -1],
			["role", "role=3", "role =", 3],
			["exact regIp", "regIp=1.2.3.4", "reg_ip =", "1.2.3.4", "reg_ip LIKE"],
			["exact lastIp", "lastIp=5.6.7.8", "last_ip =", "5.6.7.8", "last_ip LIKE"],
		])("filters by %s", async (_l, query, sqlPart, param, forbidden) => {
			const { db, calls } = dbOf({ "SELECT COUNT": { total: 0 } }, { [S.all]: [] });
			await okData(await list(req("GET", `?${query}`), envOf(db)));
			expect(calls.find((c) => c.sql.includes(sqlPart))?.params).toContain(param);
			if (forbidden) expect(calls.some((c) => c.sql.includes(forbidden))).toBe(false);
		});

		it("rejects invalid page number", async () => {
			await expectErr(await list(req("GET", "?page=0"), envOf(dbOf().db)), 400, {
				msg: "Invalid page number",
			});
		});

		it.each([
			[
				"regDateMin/Max",
				"regDateMin=1700000000&regDateMax=1800000000",
				"reg_date >= ? AND reg_date <= ?",
				[1700000000, 1800000000],
			],
			[
				"lastLoginMin alone",
				"lastLoginMin=1700000000",
				"last_login >= ?",
				[1700000000],
				"last_login <=",
			],
			["lastLoginMin=0", "lastLoginMin=0", "last_login >= ?", [0]],
			[
				"creditsMin=0/Max",
				"creditsMin=0&creditsMax=100",
				"credits >= ? AND credits <= ?",
				[0, 100],
			],
			["threadsMin/Max", "threadsMin=5&threadsMax=200", "threads >= ? AND threads <= ?", [5, 200]],
			["postsMax alone", "postsMax=50", "posts <= ?", [50], "posts >="],
			[
				"string + ranges",
				"username=alice&postsMin=10&creditsMax=500",
				"username LIKE ?|posts >= ?|credits <= ?",
				["alice%", 10, 500],
			],
		])("range filter %s", async (_l, query, reqSql, params, noSql) => {
			const { db, calls } = dbOf({ "SELECT COUNT": { total: 0 } }, { [S.all]: [] });
			await list(req("GET", `?${query}`), envOf(db));
			const countCall = calls.find((c) => c.sql.includes("COUNT"));
			for (const clause of reqSql.split("|")) expect(countCall?.sql).toContain(clause);
			if (noSql) expect(countCall?.sql).not.toContain(noSql);
			expect(countCall?.params).toEqual(params);
		});

		it("filters maintained counter columns directly without correlated recounts", async () => {
			const { db, calls } = dbOf({ "SELECT COUNT": { total: 0 } }, { "FROM users": [] });
			await list(req("GET", "?postsMin=10&threadsMax=50"), envOf(db));
			const countCall = calls.find((c) => c.sql.includes("COUNT(*)"));
			const dataCall = calls.find((c) => c.sql.includes("LIMIT") && c.sql.includes("FROM"));
			expect(countCall?.sql).toMatch(/FROM users WHERE/);
			expect(dataCall?.sql).toMatch(/FROM users WHERE/);
			expect(dataCall?.sql).not.toMatch(/SELECT \*|FROM (posts|threads)/);
			expect(countCall?.sql).toContain("posts >= ?");
			expect(countCall?.sql).toContain("threads <= ?");
			expect(countCall?.params).toContain(10);
			expect(countCall?.params).toContain(50);
		});
	});

	describe("getById & single-user ID/not-found guards", () => {
		it("getById returns explicit non-password columns and ignores retired online KV keys", async () => {
			const { db, calls } = dbOf({ [S.byId]: uRow({ id: 42 }) });
			const env = makeEnv({
				DB: db,
				KV: createMockKV({
					"online:42": JSON.stringify({ uid: 42, ip: "203.0.113.7", page: "/thread/123", ts: 1 }),
				}),
			});
			const data = await okData(await getById(req("GET", "/42"), env));
			expect(data.id).toBe(42);
			expect(data.onlineIp ?? data.onlinePage ?? data.onlineTs).toBeUndefined();
			expect(vi.mocked(env.KV.get).mock.calls.some(([k]) => k === "online:42")).toBe(false);
			const selectSql = calls.find((c) => /FROM users\s+WHERE id/.test(c.sql))?.sql;
			expect(selectSql).not.toContain("SELECT *");
			expect(selectSql).not.toContain("password");
		});

		it.each([
			["getById", getById, "GET", "", undefined, { msg: "Invalid user ID" }],
			["update", update, "PATCH", "", { username: "test" }],
			["ban", ban, "POST", "/ban", {}],
			["nuke", nuke, "POST", "/nuke"],
			["recalcCounters", recalcCounters, "POST", "/recalc-counters"],
			["unban", unban, "POST", "/unban"],
		])(
			"%s returns 404 on missing user and 400 on invalid ID",
			async (_l, fn, m, suffix, body, exp400) => {
				const { db } = dbOf({
					[S.byId]: null,
					[S.state]: null,
					"SELECT id FROM users WHERE id": null,
				});
				await expectErr(await fn(req(m, `/999${suffix}`, body), envOf(db)), 404);
				await expectErr(await fn(req(m, `/abc${suffix}`, body), envOf(db)), 400, exp400);
			},
		);
	});

	describe("update", () => {
		const validDb = (extra?: Record<string, unknown>) =>
			dbOf({
				[S.byId]: uRow({ id: 42 }),
				[S.byUsername]: null,
				[S.proj]: uRow({ id: 42 }),
				...extra,
			});

		const profileFields = Object.fromEntries(
			"signature,bio,qq,site,interest,customTitle,groupTitle,groupColor,graduateSchool,resideProvince,resideCity,campus"
				.split(",")
				.map((k) => [k, "val"]),
		);
		const counterFields = {
			...Object.fromEntries(
				"threads,posts,digestPosts,olTime,lastActivity,regDate,lastLogin,emailVerifiedAt,emailChangedAt,gender,birthYear,birthMonth,birthDay,groupStars"
					.split(",")
					.map((k, i) => [k, i]),
			),
			avatarPath: "avatars/42.jpg",
		};

		it.each([
			["username", { username: "newname" }],
			["long username", { username: "a".repeat(120) }],
			["email", { email: "new@example.com" }],
			["arbitrary email", { email: "notanemail" }],
			["credits", { credits: 500 }],
			["status", { status: -1 }],
			["role", { role: 2 }],
			["profile & IP fields", { ...profileFields, regIp: "2001:db8::1", lastIp: "192.168.1.1" }],
			["integer counters", counterFields],
		])("accepts valid update: %s", async (_l, payload) => {
			expect(
				(await okData(await update(req("PATCH", "/42", payload), envOf(validDb().db)))).id,
			).toBe(42);
		});

		it("rejects USERNAME_TAKEN (409) with CORS headers", async () => {
			const res = await update(
				rawReq("PATCH", "/42", JSON.stringify({ username: "taken" }), {
					"Content-Type": "application/json",
					Origin: "http://localhost:3000",
				}),
				envOf(validDb({ [S.byUsername]: { id: 99 } }).db),
			);
			expect(res.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:3000");
			await expectErr(res, 409, { code: "USERNAME_TAKEN" });
		});

		it.each([
			["emailNormalized alone", { emailNormalized: "taken@example.com" }],
			["email + emailNormalized", { email: "dup@example.com", emailNormalized: "dup@example.com" }],
		])("rejects EMAIL_NORMALIZED_TAKEN for %s", async (_l, payload) => {
			await expectErr(
				await update(
					req("PATCH", "/42", payload),
					envOf(validDb({ [S.byEmailNorm]: { id: 99 } }).db),
				),
				409,
				{
					code: "EMAIL_NORMALIZED_TAKEN",
				},
			);
		});

		it("auto-clears email_normalized on email-only PATCH and preserves it otherwise", async () => {
			const probedIn = (calls: { sql: string; params: unknown[] }[]) =>
				calls.find((c) => c.sql.includes(S.byEmailNorm) && c.sql.includes("="));

			const m1 = validDb();
			await okData(
				await update(req("PATCH", "/42", { email: "shared@example.com" }), envOf(m1.db)),
			);
			const upd = m1.calls.find((c) => c.sql.startsWith("UPDATE users SET"));
			expect(upd?.sql).toContain("email = ?");
			expect(upd?.sql).toContain("email_normalized = ?");
			expect(upd?.params).toContain("");
			expect(probedIn(m1.calls)).toBeUndefined();

			const m2 = validDb();
			await okData(await update(req("PATCH", "/42", { emailNormalized: "" }), envOf(m2.db)));
			expect(probedIn(m2.calls)).toBeUndefined();

			const m3 = validDb();
			await okData(
				await update(
					req("PATCH", "/42", { email: "new@example.com", emailNormalized: "new@example.com" }),
					envOf(m3.db),
				),
			);
			expect(probedIn(m3.calls)?.params[0]).toBe("new@example.com");

			const m4 = validDb();
			await okData(await update(req("PATCH", "/42", { username: "renamed" }), envOf(m4.db)));
			expect(m4.calls.find((c) => c.sql.startsWith("UPDATE users SET"))?.sql).not.toContain(
				"email_normalized = ?",
			);
		});

		it.each([
			["empty body", {}, "At least one field must be provided"],
			["invalid status", { status: 5 }, "status must be 0, -1, or -2"],
			["invalid role", { role: 5 }, "role must be 0, 1, 2, or 3"],
			["non-string email", { email: 12345 }, "email must be a string"],
			["non-integer counter", { threads: 1.5 }, "threads must be an integer"],
			["non-string profile", { bio: 5 }, "bio must be a string"],
		])("rejects %s", async (_l, payload, msg) => {
			await expectErr(await update(req("PATCH", "/42", payload), envOf(validDb().db)), 400, {
				msg,
			});
		});

		it.each([
			{ purgedAt: 9999 },
			{ purgedBy: 1 },
			{ passwordHash: "x" },
			{ purged_at: 1 },
			{ signature: "hi", purgedAt: 9999 },
		])("rejects read-only payload %j", async (payload) => {
			const res = await update(req("PATCH", "/42", payload), envOf(validDb().db));
			expect(res.status).toBe(400);
			expect((await res.json()).error.details.message).toContain("read-only");
		});

		it.each(["avatar", "avatarPath"])("rejects upload-only %s edits", async (field) => {
			const { db, calls } = validDb();
			expect((await update(req("PATCH", "/42", { [field]: "new.png" }), envOf(db))).status).toBe(
				400,
			);
			expect(calls.some((c) => c.sql.startsWith("UPDATE users"))).toBe(false);
		});
	});

	describe("ban & nuke", () => {
		it.each([
			["empty JSON body", req("POST", "/42/ban", {})],
			["no body", rawReq("POST", "/42/ban")],
		])("simple ban without content deletion (%s)", async (_l, request) => {
			expect(await okData(await ban(request, envOf(dbOf(activeUser).db)))).toMatchObject({
				banned: true,
				contentDeleted: false,
			});
		});

		it("ban with deleteContent deletes threads/posts and handles collateral authors", async () => {
			const { db, batchCalls } = dbOf(activeUser, {
				[S.ownedThr]: [
					{ id: 10, forum_id: 1, replies: 3 },
					{ id: 11, forum_id: 2, replies: 1 },
				],
				[S.postsJoin]: makePosts(8, 6),
				[S.cntForumPosts]: [{ forum_id: 1, cnt: 2 }],
				[S.cntThrPosts]: [{ thread_id: 20, cnt: 2 }],
			});
			expect(
				await okData(await ban(req("POST", "/42/ban", { deleteContent: true }), envOf(db))),
			).toMatchObject({
				banned: true,
				contentDeleted: true,
				threadsDeleted: 2,
				postsDeleted: 8,
			});
			expect(batchCalls).toHaveLength(2);
			expect(batchCalls[0]).toHaveLength(2);
			expect(batchCalls[1].length).toBeLessThanOrEqual(12);

			const col = dbOf(activeUser, {
				[S.ownedThr]: [{ id: 10, forum_id: 1, replies: 5 }],
				[S.cntForumPosts]: [],
				[S.cntThrPosts]: [],
				"SELECT author_id, COUNT(*) as cnt FROM posts WHERE thread_id IN": [
					{ author_id: 99, cnt: 3 },
				],
			});
			expect(
				(await okData(await ban(req("POST", "/42/ban", { deleteContent: true }), envOf(col.db))))
					.contentDeleted,
			).toBe(true);
		});

		it("ban purges attachments/post_comments before DELETE FROM posts/threads (FK regression)", async () => {
			const { db, calls } = dbOf(activeUser, {
				[S.ownedThr]: [{ id: 10, forum_id: 1, replies: 1 }],
				[S.cntForumPosts]: [{ forum_id: 1, cnt: 1 }],
				[S.cntThrPosts]: [{ thread_id: 20, cnt: 1 }],
				[S.postsJoin]: [{ id: 77, thread_id: 20, forum_id: 1, author_id: 42 }],
			});
			await okData(await ban(req("POST", "/42/ban", { deleteContent: true }), envOf(db)));
			const idx = (s: string) => calls.findIndex((c) => c.sql.includes(s));
			const children = [
				idx("DELETE FROM attachments WHERE thread_id IN"),
				idx("DELETE FROM post_comments WHERE thread_id IN"),
				idx("DELETE FROM attachments WHERE post_id IN"),
				idx("DELETE FROM post_comments WHERE post_id IN"),
			];
			const idxPosts = calls.findIndex((c) => c.sql.startsWith("DELETE FROM posts WHERE id IN"));
			const idxThreads = calls.findIndex((c) => c.sql.startsWith("DELETE FROM threads WHERE id"));
			expect(Math.min(...children)).toBeGreaterThanOrEqual(0);
			expect(idxPosts).toBeGreaterThan(Math.max(...children));
			expect(idxThreads).toBeGreaterThan(idxPosts);
			expect(
				calls.find(
					(c) => c.sql.includes("DELETE FROM posts") && c.sql.includes("thread_id NOT IN"),
				),
			).toBeUndefined();
		});

		it("nuke deletes all content and handles empty-content account", async () => {
			const { db, batchCalls } = dbOf(activeUser, {
				[S.ownedThr]: [{ id: 10, forum_id: 1, replies: 2 }],
				[S.postsJoin]: makePosts(6, 3),
				[S.cntForumPosts]: [{ forum_id: 1, cnt: 3 }],
				[S.cntThrPosts]: [{ thread_id: 20, cnt: 3 }],
			});
			expect(await okData(await nuke(req("POST", "/42/nuke"), envOf(db)))).toMatchObject({
				nuked: true,
				threadsDeleted: 1,
				postsDeleted: 6,
			});
			expect(batchCalls).toHaveLength(2);
			expect(batchCalls[0]).toHaveLength(2);
			expect(batchCalls[1].length).toBeLessThanOrEqual(12);

			const empty = dbOf(activeUser, {
				[S.ownedThr]: [],
				[S.cntForumPosts]: [],
				[S.cntThrPosts]: [],
			});
			expect(await okData(await nuke(req("POST", "/42/nuke"), envOf(empty.db)))).toMatchObject({
				nuked: true,
				threadsDeleted: 0,
				postsDeleted: 0,
			});
			expect(empty.batchCalls).toHaveLength(2);
			expect(empty.batchCalls[1]).toHaveLength(1);
		});
	});

	describe("purge (D4-b full pipeline)", () => {
		const targetRow = {
			id: 42,
			username: "victim",
			status: 0,
			role: 0,
			avatar_path: "avatars/42.png",
		};
		const okBody = { confirm: "ok" };

		const purgeReq = (
			id: number | string,
			body: unknown,
			actor?: { email?: string; name?: string },
		) =>
			rawReq("POST", `/${id}/purge`, typeof body === "string" ? body : JSON.stringify(body), {
				"Content-Type": "application/json",
				...(actor?.email !== undefined ? { "X-Admin-Actor-Email": actor.email } : {}),
				...(actor?.name !== undefined ? { "X-Admin-Actor-Name": actor.name } : {}),
			});
		const purgeDb = (extraFirst?: Record<string, unknown>, extraAll?: Record<string, unknown[]>) =>
			dbOf(
				{
					[S.purgeRow]: targetRow,
					[S.cntComments]: { cnt: 0 },
					[S.cntMsgs]: { cnt: 0 },
					...extraFirst,
				},
				{ [S.ownedThr]: [], [S.postsJoin]: [], [S.attFiles]: [], ...extraAll },
			);
		const runPurge = (
			db: D1Database,
			opts?: {
				id?: number | string;
				body?: unknown;
				r2?: R2Bucket;
				actor?: { email?: string; name?: string };
			},
		) =>
			purge(
				purgeReq(opts?.id ?? 42, opts?.body ?? okBody, opts?.actor),
				makeEnv({ DB: db, R2: opts?.r2 ?? createMockR2() }),
			);

		it.each([
			["invalid JSON", 42, "not-json", null, 400, "INVALID_BODY"],
			["missing confirm", 42, {}, null, 400, "INVALID_BODY"],
			["non-string confirm", 42, { confirm: 123 }, null, 400, "INVALID_BODY"],
			["confirm mismatch", 42, { confirm: "yes" }, null, 400, "CONFIRM_MISMATCH"],
			["invalid path id", "abc", okBody, null, 400],
			["missing user", 42, okBody, null, 404, "USER_NOT_FOUND"],
			["staff role=1", 42, okBody, { ...targetRow, role: 1 }, 403, "CANNOT_PURGE_STAFF"],
			["staff role=2", 42, okBody, { ...targetRow, role: 2 }, 403, "CANNOT_PURGE_STAFF"],
			["staff role=3", 42, okBody, { ...targetRow, role: 3 }, 403, "CANNOT_PURGE_STAFF"],
		])("rejects %s", async (_l, id, body, row, status, code) => {
			const res = await runPurge(dbOf({ [S.purgeRow]: row }).db, { id, body });
			await expectErr(res, status, code ? { code } : undefined);
		});

		it("confirms idempotent success without cleanup when target.status === -99", async () => {
			const { db } = dbOf({ [S.purgeRow]: { ...targetRow, status: -99 } });
			expect(await okData(await runPurge(db))).toEqual({
				purged: true,
				id: 42,
				alreadyPurged: true,
			});
			expect(db.batch).not.toHaveBeenCalled();
		});

		it("happy path: runs DB batch + metadata repair, deletes R2, preserves audit tables, returns counts", async () => {
			const { db, calls, batchCalls } = purgeDb(
				{ [S.cntComments]: { cnt: 5 }, [S.cntAtts]: { cnt: 4 }, [S.cntMsgs]: { cnt: 3 } },
				{
					[S.ownedThr]: [{ id: 100, forum_id: 7 }],
					[S.postsJoin]: [
						{ id: 150, thread_id: 100, forum_id: 7, author_id: 42 },
						{ id: 151, thread_id: 100, forum_id: 7, author_id: 99 },
						{ id: 201, thread_id: 300, forum_id: 8, author_id: 42 },
					],
					[S.attFiles]: [
						{ file_path: "att/a.png", post_id: 150 },
						{ file_path: "att/b.png", post_id: 201 },
					],
				},
			);
			const r2 = createMockR2();
			const data = await okData(
				await runPurge(db, { r2, actor: { email: "admin@example.com", name: "Admin User" } }),
			);
			expect(data).toMatchObject({
				purged: true,
				id: 42,
				deleted: { threads: 1, posts: 3, comments: 5, attachments: 4, messages: 3 },
				audit: { actorEmail: "admin@example.com", actorName: "Admin User" },
				r2: { deletedCount: 3, failed: [] },
			});
			expect(batchCalls).toHaveLength(2);

			const allSqls = calls.map((c) => c.sql).join("\n");
			for (const t of ["reports", "admin_logs", "ip_bans", "censor_words", "announcements"]) {
				expect(allSqls).not.toMatch(new RegExp(`\\b(FROM|DELETE FROM) ${t}\\b`));
			}
			for (const p of [
				"threads WHERE author_id",
				"FROM posts p LEFT JOIN threads t",
				"WHERE p.author_id = ?",
				"messages WHERE sender_id = ? OR receiver_id = ?",
				"attachments",
				"file_path",
				"sticky >= 0",
				"invisible = 0",
			]) {
				expect(allSqls).toContain(p);
			}
			for (const table of ["post_comments", "attachments"]) {
				const delSql = calls.find((c) => c.sql.startsWith(`DELETE FROM ${table}`))?.sql;
				expect(delSql).toMatch(/author_id = \?/);
				expect(delSql).toMatch(/post_id IN/);
				expect(delSql).toMatch(/thread_id IN/);
			}
			expect(
				calls.some((c) => c.sql.includes("UPDATE threads SET") && c.sql.includes("WITH latest")),
			).toBe(true);
			expect(
				calls.some((c) => c.sql.includes("UPDATE forums SET") && c.sql.includes("WITH latest")),
			).toBe(true);
			expect(
				(r2.delete as ReturnType<typeof vi.fn>).mock.calls.flatMap((c: unknown[]) => c[0]).sort(),
			).toEqual(["att/a.png", "att/b.png", "avatars/42.png"]);
		});

		it("retains avatar referenced by another user (and defaults null counts to 0)", async () => {
			const { db, calls } = dbOf({
				[S.purgeRow]: targetRow,
				"SELECT id FROM users WHERE avatar_path": { id: 99 },
			});
			const r2 = createMockR2();
			expect((await okData(await runPurge(db, { r2 }))).r2.deletedCount).toBe(0);
			expect(r2.delete).not.toHaveBeenCalled();
			expect(
				calls.find((c) => c.sql.startsWith("SELECT id FROM users WHERE avatar_path"))?.params,
			).toEqual(["avatars/42.png", 42]);
		});

		it("returns 500 PURGE_DB_FAILED if DB batch throws (R2 not touched)", async () => {
			const { db } = purgeDb();
			(db.batch as ReturnType<typeof vi.fn>)
				.mockResolvedValueOnce([
					{ success: true, results: [], meta: {} },
					{ success: true, results: [], meta: {} },
				])
				.mockRejectedValueOnce(new Error("d1 batch boom"));
			const r2 = createMockR2();
			await expectErr(await runPurge(db, { r2 }), 500, { code: "PURGE_DB_FAILED" });
			expect((r2.delete as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
		});

		it("records R2 failures without failing request and handles survivor-thread-only comments", async () => {
			const r2 = createMockR2();
			(r2.delete as ReturnType<typeof vi.fn>).mockImplementationOnce(async () => {
				throw new Error("r2 boom");
			});
			expect((await okData(await runPurge(purgeDb().db, { r2 }))).r2).toEqual({
				deletedCount: 0,
				failed: [{ key: "avatars/42.png", error: "r2 boom" }],
			});

			const surv = purgeDb({ [S.cntComments]: { cnt: 7 }, [S.cntAtts]: { cnt: 0 } });
			expect((await okData(await runPurge(surv.db))).deleted).toMatchObject({
				comments: 7,
				attachments: 0,
			});
			const delSql = surv.calls.find((c) => c.sql.startsWith("DELETE FROM post_comments"))?.sql;
			expect(delSql).toMatch(/author_id = \?/);
			expect(delSql).not.toMatch(/post_id IN|thread_id IN/);
		});
	});

	describe("ALREADY_PURGED cross-handler guards (D4-a)", () => {
		const tomb = { id: 42, status: -99, role: 0 };
		const inTomb = { [S.idIn]: [{ id: 42 }] };
		const tombFirst = { [S.byId]: uRow(tomb), [S.state]: tomb, [S.idStatus]: tomb };

		it.each([
			["update", update, "PATCH", "/42", { credits: 1 }],
			["ban", ban, "POST", "/42/ban"],
			["nuke", nuke, "POST", "/42/nuke"],
			["recalcCounters", recalcCounters, "POST", "/42/recalc-counters"],
			["batchRole", batchRole, "POST", "/batch-role", { ids: [42, 43], role: 0 }],
			["batchRecalc", batchRecalcCounters, "POST", "/batch-recalc-counters", { ids: [42, 43] }],
		])("%s rejects tombstoned user with 409 ALREADY_PURGED", async (_n, fn, m, p, b) => {
			await expectErr(await fn(req(m, p, b), envOf(dbOf(tombFirst, inTomb).db)), 409, {
				code: "ALREADY_PURGED",
			});
		});

		it("batchStatus rejects with 409 ALREADY_PURGED and tombstoneIds", async () => {
			const res = await batchStatus(
				req("POST", "/batch-status", { ids: [42, 43], status: 0 }),
				envOf(dbOf(undefined, inTomb).db),
			);
			expect(res.status).toBe(409);
			expect((await res.json()).error).toMatchObject({
				code: "ALREADY_PURGED",
				details: { tombstoneIds: [42] },
			});
		});
	});

	describe("batchFetch, batchStatus & batchRole", () => {
		it("batchFetch returns matching users, binds IN params, and handles empty/non-numeric IDs", async () => {
			const { db, calls } = dbOf(undefined, { [S.allIn]: [uRow({ id: 5 }), uRow({ id: 10 })] });
			expect(
				await okData(await batchFetch(req("GET", "/batch?ids=5,10,15"), envOf(db))),
			).toHaveLength(2);
			const inCall = calls.find((c) => c.sql.includes("IN"));
			expect(inCall?.sql).toContain("SELECT");
			expect(inCall?.params).toEqual([5, 10, 15]);

			for (const p of ["/batch?ids=999", "/batch?ids=abc,def"]) {
				expect(
					await okData(
						await batchFetch(req("GET", p), envOf(dbOf(undefined, { [S.allIn]: [] }).db)),
					),
				).toEqual([]);
			}
		});

		it.each([
			["missing ids", "/batch", { msg: "ids query param required" }],
			[
				"over 100 IDs",
				`/batch?ids=${Array.from({ length: 101 }, (_, i) => i + 1).join(",")}`,
				{ code: "BATCH_LIMIT_EXCEEDED" },
			],
		])("batchFetch rejects %s", async (_l, p, exp) => {
			await expectErr(await batchFetch(req("GET", p), envOf(dbOf().db)), 400, exp);
		});

		const BATCH = {
			status: { fn: batchStatus, path: "/batch-status", sql: "UPDATE users SET status" },
			role: { fn: batchRole, path: "/batch-role", sql: "UPDATE users SET role" },
		} as const;

		it.each([
			["status", { ids: [10, 20, 30], status: -1 }, 3],
			["role", { ids: [10, 20], role: 2 }, 2],
		] as const)(
			"batch %s updates users with IN clause and returns 0 for NaN-only ids",
			async (kind, payload, changes) => {
				const { fn, path, sql } = BATCH[kind];
				const { db, calls } = createMockDb({
					runResults: { [sql]: { success: true, meta: { changes } } },
				});
				expect(await okData(await fn(req("POST", path, payload), envOf(db)))).toMatchObject({
					updated: true,
					count: changes,
				});
				expect(calls.find((c) => c.sql.includes(sql))?.sql).toContain("IN");

				const nanPayload =
					kind === "status"
						? { ids: ["abc", "def"], status: -1 }
						: { ids: ["abc", "def"], role: 2 };
				expect(
					(await okData(await fn(req("POST", path, nanPayload), envOf(dbOf().db)))).count,
				).toBe(0);
			},
		);

		const over100 = Array.from({ length: 101 }, (_, i) => i + 1);
		it.each([
			["status", "empty ids", { ids: [], status: -1 }, { msg: "ids must be a non-empty array" }],
			["status", "missing ids", { status: -1 }],
			[
				"status",
				"invalid status",
				{ ids: [10], status: 5 },
				{ msg: "status must be 0, -1, or -2" },
			],
			["status", ">100 ids", { ids: over100, status: -1 }, { code: "BATCH_LIMIT_EXCEEDED" }],
			["status", "invalid JSON", "not json"],
			["role", "empty ids", { ids: [], role: 2 }, { msg: "ids must be a non-empty array" }],
			["role", "invalid role", { ids: [10], role: 5 }, { msg: "role must be 0, 1, 2, or 3" }],
			["role", ">100 ids", { ids: over100, role: 2 }, { code: "BATCH_LIMIT_EXCEEDED" }],
			["role", "invalid JSON", "not json"],
		] as const)("batch %s rejects %s", async (kind, _l, payload, exp) => {
			const { fn, path } = BATCH[kind];
			const r =
				typeof payload === "string"
					? rawReq("POST", path, payload, { "Content-Type": "application/json" })
					: req("POST", path, payload);
			await expectErr(await fn(r, envOf(dbOf().db)), 400, exp);
		});
	});

	describe("recalcCounters, batchRecalcCounters, listStaff & unban", () => {
		it("recalcCounters handles non-zero and zero/null counts", async () => {
			const call = (first: Record<string, unknown>) =>
				recalcCounters(req("POST", "/42/recalc-counters"), envOf(dbOf(first).db));
			const d1 = await okData(
				await call({
					[S.idStatus]: { id: 42, status: 0 },
					"FROM posts WHERE author_id": { cnt: 20 },
					"digest > 0": { cnt: 2 },
					"SELECT * FROM threads WHERE author_id": { cnt: 5 },
				}),
			);
			expect(d1).toMatchObject({ id: 42, threads: 5, posts: 20, digestPosts: 2 });
			const d0 = await okData(await call({ [S.idStatus]: { id: 42, status: 0 } }));
			expect(d0).toMatchObject({ threads: 0, posts: 0, digestPosts: 0 });
		});

		it("batchRecalcCounters recalculates specific IDs, all active users, empty body, and empty list", async () => {
			const p = "/batch-recalc-counters";
			const spec = dbOf(undefined, {
				[S.uThrIn]: [{ author_id: 1, cnt: 3 }],
				[S.uPostIn]: [{ author_id: 1, cnt: 10 }],
				[S.uDigIn]: [{ author_id: 1, cnt: 1 }],
			});
			vi.mocked(spec.db.batch).mockImplementationOnce(async (stmts) => {
				spec.batchCalls.push(stmts);
				return [{ success: true, results: [], meta: { changes: 2 } }] as D1Result[];
			});
			const d1 = await okData(
				await batchRecalcCounters(req("POST", p, { ids: [1, 2] }), envOf(spec.db)),
			);
			expect(d1.updated).toBe(2);
			expect(spec.batchCalls).toHaveLength(1);

			const all = dbOf(undefined, {
				"SELECT id FROM users WHERE status": [{ id: 1 }, { id: 2 }],
				[S.uThrIn]: [],
				[S.uPostIn]: [],
			});
			vi.mocked(all.db.batch).mockResolvedValueOnce([
				{ success: true, results: [], meta: { changes: 2 } },
			] as D1Result[]);
			const d2 = await okData(await batchRecalcCounters(req("POST", p, {}), envOf(all.db)));
			expect(d2.updated).toBe(2);
			await okData(await batchRecalcCounters(rawReq("POST", p), envOf(all.db)));

			const emptyDb = dbOf(undefined, { "SELECT id FROM users WHERE status": [] }).db;
			const d3 = await okData(await batchRecalcCounters(req("POST", p, {}), envOf(emptyDb)));
			expect(d3.updated).toBe(0);
		});

		it("batchRecalcCounters rejects invalid JSON and >1000 IDs", async () => {
			const env = envOf(dbOf().db);
			const p = "/batch-recalc-counters";
			await expectErr(
				await batchRecalcCounters(
					rawReq("POST", p, "{ bad", { "Content-Type": "application/json" }),
					env,
				),
				400,
			);
			const ids = Array.from({ length: 1001 }, (_, i) => i + 1);
			await expectErr(await batchRecalcCounters(req("POST", p, { ids }), env), 400, {
				code: "BATCH_LIMIT_EXCEEDED",
			});
		});

		it("listStaff returns staff rows and empty list", async () => {
			const staffCall = (rows: unknown[]) =>
				listStaff(
					req("GET", "/staff"),
					envOf(dbOf(undefined, { "SELECT * FROM users WHERE role > 0": rows }).db),
				);
			expect(
				await okData(await staffCall([1, 2, 3].map((role) => uRow({ id: role, role })))),
			).toHaveLength(3);
			expect(await okData(await staffCall([]))).toEqual([]);
		});

		it("unban flips status from -1 to 0 and rejects non-banned or tombstoned users", async () => {
			const { db, calls } = dbOf({ [S.state]: { id: 42, status: -1, role: 0 } });
			expect(await okData(await unban(actorReq("POST", "/42/unban"), envOf(db)))).toEqual({
				unbanned: true,
				id: 42,
				previousStatus: -1,
			});
			expect(
				calls.find((c) => c.sql.includes("UPDATE users SET status = 0") && c.params[0] === 42),
			).toBeTruthy();

			await expectErr(await unban(actorReq("POST", "/42/unban"), envOf(dbOf(activeUser).db)), 400, {
				code: "INVALID_REQUEST",
			});
			const tombDb = dbOf({ [S.state]: { id: 42, status: -99, role: 0 } }).db;
			expect((await unban(actorReq("POST", "/42/unban"), envOf(tombDb))).status).toBe(409);
		});
	});

	describe("F3-a audit instrumentation", () => {
		it("ban (no content delete) writes user.ban audit row with actor & IP", async () => {
			const { db, calls } = dbOf(activeUser);
			await okData(await ban(actorReq("POST", "/42/ban", {}), envOf(db)));
			const insert = auditOf(calls);
			expect(insert?.params.slice(1, 5)).toEqual(["Alice", "user.ban", "user", 42]);
			expect(insert?.params[6]).toBe("1.2.3.4");
			expect(JSON.parse(insert?.params[5] as string)).toMatchObject({
				mode: "ban",
				deletedContent: false,
				actorEmail: "alice@example.com",
			});
		});

		it.each([
			[
				"ban with content delete",
				ban,
				"/42/ban",
				{ deleteContent: true },
				"user.ban",
				{ mode: "ban_delete_content", deletedContent: true, deletedThreads: 1 },
			],
			["nuke", nuke, "/42/nuke", undefined, "user.nuke", { deletedThreads: 1 }],
		])("%s writes audit row with deletion counts", async (_l, fn, p, body, action, expected) => {
			const { db, calls } = dbOf(activeUser, {
				[S.postsJoin]: [{ id: 10, thread_id: 10, forum_id: 1, author_id: 42 }],
				[S.ownedThr]: [{ id: 10, forum_id: 1, replies: 3 }],
				[S.cntForumPosts]: [{ forum_id: 1, cnt: 2 }],
				[S.cntThrPosts]: [{ thread_id: 20, cnt: 2 }],
			});
			await okData(await fn(actorReq("POST", p, body), envOf(db)));
			const insert = auditOf(calls);
			expect(insert?.params[2]).toBe(action);
			const details = JSON.parse(insert?.params[5] as string);
			expect(details).toMatchObject(expected);
			expect(details.deletedPosts).toBeGreaterThan(0);
		});

		it("unban records actor email with headers and falls back to system without headers", async () => {
			const banned = { [S.state]: { id: 42, status: -1, role: 0 } };
			const m1 = dbOf(banned);
			await unban(actorReq("POST", "/42/unban"), envOf(m1.db));
			const a1 = auditOf(m1.calls);
			expect(a1?.params[2]).toBe("user.unban");
			expect(a1?.params[4]).toBe(42);
			expect(JSON.parse(a1?.params[5] as string)).toMatchObject({
				previousStatus: -1,
				actorEmail: "alice@example.com",
			});

			const m2 = dbOf(banned);
			await unban(rawReq("POST", "/42/unban"), envOf(m2.db));
			const a2 = auditOf(m2.calls);
			expect(a2?.params[1]).toBe("system");
			expect("actorEmail" in JSON.parse(a2?.params[5] as string)).toBe(false);
		});
	});
});
