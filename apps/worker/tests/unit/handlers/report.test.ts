import { describe, expect, it } from "vitest";
import {
	checkPermission,
	create,
	optionsPostingPermission,
	optionsReports,
	REPORT_REASONS,
} from "../../../src/handlers/report";
import { createJwt } from "../../../src/lib/jwt";
import { createMockDb, makeEnv, TEST_CAP_TOKEN, TEST_JWT_SECRET } from "../../helpers";
import {
	expectEmailNotVerifiedResponse,
	makeUnverifiedEnv,
	unverifiedUserJwt,
} from "../helpers/email-gate";

type Row = Record<string, unknown>;
type Setting = { key: string; value: string };

const PUBLIC_FORUM = { status: 1, visibility: "public" };
const NO_THREAD: Setting[] = [{ key: "features.content.allow_new_thread", value: "false" }];
const NO_REPLY: Setting[] = [{ key: "features.content.allow_reply", value: "false" }];
const NO_BOTH: Setting[] = [...NO_THREAD, ...NO_REPLY];

const makeUserToken = (userId = 1, role = 0) =>
	createJwt({ userId, role, exp: Math.floor(Date.now() / 1000) + 3600 }, TEST_JWT_SECRET);

function reportReq(method: string, path: string, token?: string, body?: unknown): Request {
	const headers: Record<string, string> = { "Content-Type": "application/json" };
	if (token) headers.Authorization = `Bearer ${token}`;
	const rawBody =
		typeof body === "string"
			? body
			: body !== undefined
				? JSON.stringify(
						body && typeof body === "object" && !Array.isArray(body)
							? { capToken: TEST_CAP_TOKEN, ...(body as Row) }
							: body,
					)
				: undefined;
	return new Request(`https://api.example.com${path}`, {
		method,
		headers,
		...(rawBody !== undefined ? { body: rawBody } : {}),
	});
}

function buildReportEnv(
	opts: {
		role?: number;
		status?: number;
		emailVerifiedAt?: number;
		regDate?: number;
		avatarPath?: string;
		post?: Row | null;
		postThread?: Row | null;
		thread?: Row | null;
		targetUser?: Row | null;
		forum?: Row | null;
		duplicate?: boolean;
		insertId?: number;
		settings?: Setting[];
	} = {},
) {
	const role = opts.role ?? 0;
	const status = opts.status ?? 0;
	const evAt = opts.emailVerifiedAt ?? 1_700_000_000;
	const firstResults: Record<string, unknown> = {
		"SELECT role, status": { role, status, email_verified_at: evAt },
		"SELECT email_verified_at": { email_verified_at: evAt },
		"SELECT status, avatar_path, reg_date, role FROM users": {
			status,
			avatar_path: opts.avatarPath ?? "avatars/test.jpg",
			reg_date: opts.regDate ?? 0,
			role,
		},
		"SELECT username FROM users": { username: "testuser" },
	};
	if ("post" in opts) firstResults["SELECT id, thread_id, author_id FROM posts"] = opts.post;
	if ("postThread" in opts) firstResults["SELECT forum_id FROM threads"] = opts.postThread;
	if ("thread" in opts) firstResults["SELECT id, forum_id, author_id FROM threads"] = opts.thread;
	if ("targetUser" in opts) firstResults["SELECT id, status FROM users"] = opts.targetUser;
	if ("forum" in opts) firstResults["SELECT status, visibility FROM forums"] = opts.forum;
	if (opts.duplicate) firstResults["SELECT 1 FROM reports WHERE reporter_id"] = { 1: 1 };

	const { db, calls } = createMockDb({
		firstResults,
		allResults: { "SELECT key, value FROM settings": opts.settings ?? [] },
		runResults: {
			"INSERT INTO reports": {
				success: true,
				meta: { last_row_id: opts.insertId ?? 42, changes: 1 },
			},
		},
	});
	return { env: makeEnv({ DB: db }), calls };
}

describe("REPORT_REASONS & OPTIONS handlers", () => {
	it("exports all 6 preset reasons and returns 204 CORS for OPTIONS", () => {
		expect(REPORT_REASONS).toEqual([
			"垃圾广告",
			"违规内容",
			"人身攻击",
			"虚假信息",
			"侵权内容",
			"其他",
		]);
		for (const [path, handler] of [
			["/api/v1/reports", optionsReports],
			["/api/v1/posting-permission", optionsPostingPermission],
		] as const) {
			const res = handler(reportReq("OPTIONS", path));
			expect(res.status).toBe(204);
			expect(res.headers.get("Access-Control-Allow-Methods")).toBeTruthy();
		}
	});
});

describe("POST /api/v1/reports", () => {
	const postBody = (over?: Row) => ({ type: "post", targetId: 1, reason: "垃圾广告", ...over });

	it("returns 401 without auth and 403 when user is banned", async () => {
		expect(
			(await create(reportReq("POST", "/api/v1/reports", undefined, postBody()), makeEnv())).status,
		).toBe(401);
		const banned = buildReportEnv({ status: -1 });
		expect(
			(
				await create(
					reportReq("POST", "/api/v1/reports", await makeUserToken(), postBody()),
					banned.env,
				)
			).status,
		).toBe(403);
	});

	it.each<[string, unknown, number, string?, string?]>([
		["invalid JSON body", "invalid json", 400, "INVALID_BODY"],
		["unknown type", postBody({ type: "forum" }), 400, "INVALID_REQUEST", "type"],
		["invalid targetId", postBody({ targetId: "abc" }), 400, undefined, "targetId"],
		["invalid reason", postBody({ reason: "无效理由" }), 400, undefined, "reason"],
	])("rejects %s", async (_name, body, status, code, msgSubstr) => {
		const res = await create(
			reportReq("POST", "/api/v1/reports", await makeUserToken(), body),
			buildReportEnv().env,
		);
		expect(res.status).toBe(status);
		const data = (await res.json()) as { error: { code: string; details?: { message: string } } };
		if (code) expect(data.error.code).toBe(code);
		if (msgSubstr) expect(data.error.details?.message).toContain(msgSubstr);
	});

	it.each<[string, string, number, string]>([
		["missing cap token", "", 400, "CAPTCHA_REQUIRED"],
		["forged cap token", "forged", 403, "CAPTCHA_INVALID"],
	])("rejects %s before writing a report", async (_name, capToken, status, code) => {
		const { env, calls } = buildReportEnv();
		const res = await create(
			reportReq("POST", "/api/v1/reports", await makeUserToken(), postBody({ capToken })),
			env,
		);
		expect(res.status).toBe(status);
		expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
		expect(calls.some((c) => /INSERT INTO reports/i.test(c.sql))).toBe(false);
	});

	const ownPost = {
		post: { id: 1, thread_id: 1, author_id: 1 },
		postThread: { forum_id: 1 },
		forum: PUBLIC_FORUM,
	};
	const otherPost = {
		post: { id: 1, thread_id: 1, author_id: 2 },
		postThread: { forum_id: 1 },
		forum: PUBLIC_FORUM,
	};

	it.each<[string, Parameters<typeof buildReportEnv>[0], string, number, number, string?]>([
		["post not found", {}, "post", 999, 404, "TARGET_NOT_FOUND"],
		["invisible post", {}, "post", 1, 404, "TARGET_NOT_FOUND"],
		[
			"post in hidden thread",
			{ post: { id: 1, thread_id: 1, author_id: 2 } },
			"post",
			1,
			404,
			"TARGET_NOT_FOUND",
		],
		["own post", ownPost, "post", 1, 400, "CANNOT_REPORT_SELF"],
		[
			"duplicate post report",
			{ ...otherPost, duplicate: true },
			"post",
			1,
			400,
			"DUPLICATE_REPORT",
		],
		["thread not found", {}, "thread", 999, 404, "TARGET_NOT_FOUND"],
		[
			"own thread",
			{ thread: { id: 5, forum_id: 1, author_id: 1 }, forum: PUBLIC_FORUM },
			"thread",
			5,
			400,
			"CANNOT_REPORT_SELF",
		],
		[
			"duplicate thread report",
			{ thread: { id: 5, forum_id: 1, author_id: 2 }, forum: PUBLIC_FORUM, duplicate: true },
			"thread",
			5,
			400,
			"DUPLICATE_REPORT",
		],
		["target user not found", {}, "user", 999, 404],
		["tombstoned user", { targetUser: { id: 9, status: -99 } }, "user", 9, 404, "TARGET_NOT_FOUND"],
		[
			"reporting self (user)",
			{ targetUser: { id: 1, status: 0 } },
			"user",
			1,
			400,
			"CANNOT_REPORT_SELF",
		],
		[
			"duplicate user report",
			{ targetUser: { id: 9, status: 0 }, duplicate: true },
			"user",
			9,
			400,
			"DUPLICATE_REPORT",
		],
	])("rejects %s", async (_name, envOpts, type, targetId, status, code) => {
		const res = await create(
			reportReq("POST", "/api/v1/reports", await makeUserToken(), {
				type,
				targetId,
				reason: "垃圾广告",
			}),
			buildReportEnv(envOpts).env,
		);
		expect(res.status).toBe(status);
		if (code) expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
	});

	it.each<[string, Parameters<typeof buildReportEnv>[0], Row, Row, string?]>([
		[
			"post report",
			{ ...otherPost, insertId: 42 },
			postBody(),
			{ id: 42, type: "post", reason: "垃圾广告" },
		],
		[
			"thread report",
			{ thread: { id: 5, forum_id: 1, author_id: 2 }, forum: PUBLIC_FORUM, insertId: 7 },
			{ type: "thread", targetId: 5, reason: "违规内容" },
			{ id: 7, type: "thread", targetId: 5 },
			"thread",
		],
		[
			"user report",
			{ targetUser: { id: 9, status: 0 }, insertId: 11 },
			{ type: "user", targetId: 9, reason: "人身攻击" },
			{ id: 11, type: "user", targetId: 9 },
			"user",
		],
	])("creates %s and binds type in SQL", async (_name, envOpts, body, expected, expectedType) => {
		const { env, calls } = buildReportEnv(envOpts);
		const res = await create(
			reportReq("POST", "/api/v1/reports", await makeUserToken(), body),
			env,
		);
		expect(res.status).toBe(201);
		expect((await res.json()).data).toMatchObject(expected);
		if (expectedType) {
			expect(calls.find((c) => c.sql.includes("INSERT INTO reports"))?.params[0]).toBe(
				expectedType,
			);
			expect(
				calls.find((c) => c.sql.includes("FROM reports") && c.sql.includes("reporter_id"))
					?.params[1],
			).toBe(expectedType);
		}
	});
});

describe("GET /api/v1/posting-permission", () => {
	it("returns 401 without auth and 200 allowed=true for normal user", async () => {
		expect(
			(await checkPermission(reportReq("GET", "/api/v1/posting-permission"), makeEnv())).status,
		).toBe(401);
		const res = await checkPermission(
			reportReq("GET", "/api/v1/posting-permission", await makeUserToken()),
			buildReportEnv().env,
		);
		expect(res.status).toBe(200);
		expect((await res.json()).data.allowed).toBe(true);
	});

	it.each<[string, number]>([
		["banned user", -1],
		["muted user", -2],
	])("rejects %s with 403", async (_name, status) => {
		const res = await checkPermission(
			reportReq("GET", "/api/v1/posting-permission", await makeUserToken()),
			buildReportEnv({ status }).env,
		);
		expect(res.status).toBe(403);
	});

	it("denies new user under min_registration_days restriction", async () => {
		const { env } = buildReportEnv({
			regDate: Math.floor(Date.now() / 1000),
			settings: [
				{ key: "features.posting.enabled", value: "true" },
				{ key: "features.posting.min_registration_days", value: "7" },
			],
		});
		const res = await checkPermission(
			reportReq("GET", "/api/v1/posting-permission", await makeUserToken()),
			env,
		);
		expect(res.status).toBe(200);
		const data = (await res.json()) as { data: { allowed: boolean; reason: string; code: string } };
		expect(data.data.allowed).toBe(false);
		expect(data.data.reason).toBeTruthy();
		expect(data.data.code).toBeTruthy();
	});

	it.each<[string, string, Setting[], number, boolean, string?]>([
		[
			"action=thread blocked by allow_new_thread=false",
			"?action=thread",
			NO_THREAD,
			0,
			false,
			"CONTENT_DISABLED",
		],
		[
			"action=reply blocked by allow_reply=false",
			"?action=reply",
			NO_REPLY,
			0,
			false,
			"CONTENT_DISABLED",
		],
		[
			"action=comment blocked by allow_reply=false",
			"?action=comment",
			NO_REPLY,
			0,
			false,
			"CONTENT_DISABLED",
		],
		["action=message unaffected", "?action=message", NO_BOTH, 0, true],
		["action=report unaffected", "?action=report", NO_BOTH, 0, true],
		["omitted action defaults to message", "", NO_BOTH, 0, true],
		["action=thread allowed by default", "?action=thread", [], 0, true],
		["action=thread allowed for staff", "?action=thread", NO_THREAD, 1, true],
	])("%s", async (_name, query, settings, role, allowed, code) => {
		const { env } = buildReportEnv({
			role,
			avatarPath: role >= 1 ? "" : "avatars/test.jpg",
			settings,
		});
		const res = await checkPermission(
			reportReq("GET", `/api/v1/posting-permission${query}`, await makeUserToken(1, role)),
			env,
		);
		expect(res.status).toBe(200);
		const data = (await res.json()) as { data: { allowed: boolean; code?: string } };
		expect(data.data.allowed).toBe(allowed);
		if (code) expect(data.data.code).toBe(code);
	});
});

describe("report handlers — §5.4 email-verification gate", () => {
	it("create: unverified user → 403 EMAIL_NOT_VERIFIED with no business SQL", async () => {
		const { env, calls } = makeUnverifiedEnv(1);
		const res = await create(
			reportReq("POST", "/api/v1/reports", await unverifiedUserJwt(1), {
				targetType: "post",
				targetId: 1,
				reason: "spam",
			}),
			env,
		);
		await expectEmailNotVerifiedResponse(res);
		expect(calls).toHaveLength(1);
		expect(calls[0].sql).toContain("SELECT role, status, email_verified_at FROM users");
	});

	it("checkPermission: unverified user gets 200 { allowed: false, code: EMAIL_NOT_VERIFIED }", async () => {
		const res = await checkPermission(
			reportReq("GET", "/api/v1/posting-permission", await makeUserToken()),
			buildReportEnv({ emailVerifiedAt: 0 }).env,
		);
		expect(res.status).toBe(200);
		const data = (await res.json()) as { data: { allowed: boolean; reason: string; code: string } };
		expect(data.data.allowed).toBe(false);
		expect(data.data.code).toBe("EMAIL_NOT_VERIFIED");
		expect(data.data.reason).toBeTruthy();
	});
});
