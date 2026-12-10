import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../src/lib/cache/invalidate", async () => {
	const actual = await vi.importActual<typeof import("../../../src/lib/cache/invalidate")>(
		"../../../src/lib/cache/invalidate",
	);
	return {
		...actual,
		bumpThreadMetaGen: vi.fn(async () => "g"),
		bumpThreadListGen: vi.fn(async () => "g"),
	};
});

vi.mock("../../../src/lib/censor", () => ({
	applyCensorFilter: vi.fn(async (content: string) => ({ banned: false, content })),
}));

import { editThreadSubject } from "../../../src/handlers/thread-edit";
import { bumpThreadListGen, bumpThreadMetaGen } from "../../../src/lib/cache/invalidate";
import { applyCensorFilter } from "../../../src/lib/censor";
import { createJwtForRole, createMockDb, makeEnv } from "../../helpers";

const mockBumpMeta = bumpThreadMetaGen as ReturnType<typeof vi.fn>;
const mockBumpList = bumpThreadListGen as ReturnType<typeof vi.fn>;
const mockCensor = applyCensorFilter as ReturnType<typeof vi.fn>;

beforeEach(() => {
	vi.clearAllMocks();
	mockCensor.mockImplementation(async (content: string) => ({ banned: false, content }));
});

function dbRows(
	overrides: {
		authorId?: number;
		closed?: number;
		subject?: string;
		userRole?: number;
		userStatus?: number;
		username?: string;
		moderators?: string;
		threadMissing?: boolean;
	} = {},
) {
	const authorId = overrides.authorId ?? 10;
	const userRole = overrides.userRole ?? 0;
	const userStatus = overrides.userStatus ?? 0;
	const username = overrides.username ?? "alice";
	const moderators = overrides.moderators ?? "";
	const closed = overrides.closed ?? 0;
	const subject = overrides.subject ?? "Original title";

	const firstResults: Record<string, unknown> = {
		"SELECT role, status, email_verified_at": {
			role: userRole,
			status: userStatus,
			email_verified_at: 1700000000,
		},
		"SELECT id, username, role, status FROM users": {
			id: 10,
			username,
			role: userRole,
			status: userStatus,
		},
		"FROM forums WHERE id": { id: 1, moderators, moderator_ids: "" },
	};
	if (!overrides.threadMissing) {
		firstResults["SELECT id, forum_id, author_id, closed, subject FROM threads"] = {
			id: 5,
			forum_id: 1,
			author_id: authorId,
			closed,
			subject,
		};
	} else {
		firstResults["SELECT id, forum_id, author_id, closed, subject FROM threads"] = null;
	}
	return firstResults;
}

function makeReq(body: unknown, token: string, idPath = "5"): Request {
	return new Request(`https://api.example.com/api/v1/threads/${idPath}`, {
		method: "PATCH",
		headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
		body: typeof body === "string" ? body : JSON.stringify(body),
	});
}

describe("editThreadSubject — auth", () => {
	it("401 when Authorization header missing", async () => {
		const env = makeEnv();
		const req = new Request("https://api.example.com/api/v1/threads/5", {
			method: "PATCH",
			body: JSON.stringify({ subject: "x" }),
		});
		const res = await editThreadSubject(req, env);
		expect(res.status).toBe(401);
	});
});

describe("editThreadSubject — body validation", () => {
	it("400 on invalid JSON body", async () => {
		const token = await createJwtForRole(0, 10);
		const { db } = createMockDb({ firstResults: dbRows() });
		const env = makeEnv({ DB: db });
		const req = makeReq("not json{{{", token);
		const res = await editThreadSubject(req, env);
		expect(res.status).toBe(400);
	});

	it("400 when subject is not a string", async () => {
		const token = await createJwtForRole(0, 10);
		const { db } = createMockDb({ firstResults: dbRows() });
		const env = makeEnv({ DB: db });
		const req = makeReq({ subject: 123 }, token);
		const res = await editThreadSubject(req, env);
		expect(res.status).toBe(400);
	});

	it("400 when subject is empty after trim", async () => {
		const token = await createJwtForRole(0, 10);
		const { db } = createMockDb({ firstResults: dbRows() });
		const env = makeEnv({ DB: db });
		const req = makeReq({ subject: "   " }, token);
		const res = await editThreadSubject(req, env);
		expect(res.status).toBe(400);
	});

	it("400 when subject exceeds 200 chars", async () => {
		const token = await createJwtForRole(0, 10);
		const { db } = createMockDb({ firstResults: dbRows() });
		const env = makeEnv({ DB: db });
		const req = makeReq({ subject: "a".repeat(201) }, token);
		const res = await editThreadSubject(req, env);
		expect(res.status).toBe(400);
	});

	it("400 when unexpected fields are passed alongside subject", async () => {
		const token = await createJwtForRole(0, 10);
		const { db } = createMockDb({ firstResults: dbRows() });
		const env = makeEnv({ DB: db });
		const req = makeReq({ subject: "ok", sticky: 2 }, token);
		const res = await editThreadSubject(req, env);
		expect(res.status).toBe(400);
		const json = (await res.json()) as { error?: { details?: { message?: string } } };
		expect(json.error?.details?.message ?? "").toContain("sticky");
	});

	it("400 on invalid thread ID path segment", async () => {
		const token = await createJwtForRole(0, 10);
		const { db } = createMockDb({ firstResults: dbRows() });
		const env = makeEnv({ DB: db });
		const req = makeReq({ subject: "ok" }, token, "abc");
		const res = await editThreadSubject(req, env);
		expect(res.status).toBe(400);
	});
});

describe("editThreadSubject — not found / forbidden", () => {
	it("404 when thread does not exist", async () => {
		const token = await createJwtForRole(0, 10);
		const { db } = createMockDb({ firstResults: dbRows({ threadMissing: true }) });
		const env = makeEnv({ DB: db });
		const req = makeReq({ subject: "ok" }, token);
		const res = await editThreadSubject(req, env);
		expect(res.status).toBe(404);
	});

	it("403 when active user is neither author nor moderator", async () => {
		const token = await createJwtForRole(0, 10);
		const { db } = createMockDb({ firstResults: dbRows({ authorId: 99 }) });
		const env = makeEnv({ DB: db });
		const req = makeReq({ subject: "new title" }, token);
		const res = await editThreadSubject(req, env);
		expect(res.status).toBe(403);
		expect(mockBumpMeta).not.toHaveBeenCalled();
	});

	it("403 when author tries to edit a CLOSED thread", async () => {
		const token = await createJwtForRole(0, 10);
		const { db } = createMockDb({
			firstResults: dbRows({ authorId: 10, closed: 1, username: "alice" }),
		});
		const env = makeEnv({ DB: db });
		const req = makeReq({ subject: "new title" }, token);
		const res = await editThreadSubject(req, env);
		expect(res.status).toBe(403);
		expect(mockBumpMeta).not.toHaveBeenCalled();
	});
});

describe("editThreadSubject — censor", () => {
	it("403 CONTENT_BANNED when censor reports banned", async () => {
		mockCensor.mockResolvedValueOnce({ banned: true, content: "blocked" });
		const token = await createJwtForRole(0, 10);
		const { db } = createMockDb({ firstResults: dbRows({ authorId: 10 }) });
		const env = makeEnv({ DB: db });
		const req = makeReq({ subject: "spam" }, token);
		const res = await editThreadSubject(req, env);
		expect(res.status).toBe(403);
		const json = (await res.json()) as { error?: { code?: string } };
		expect(json.error?.code).toBe("CONTENT_BANNED");
		expect(mockBumpMeta).not.toHaveBeenCalled();
	});

	it("uses filtered subject from censor on replace action", async () => {
		mockCensor.mockResolvedValueOnce({ banned: false, content: "Hello ****" });
		const token = await createJwtForRole(0, 10);
		const { db, calls } = createMockDb({ firstResults: dbRows({ authorId: 10 }) });
		const env = makeEnv({ DB: db });
		const req = makeReq({ subject: "Hello badword" }, token);
		const res = await editThreadSubject(req, env);
		expect(res.status).toBe(200);
		const update = calls.find((c) => c.sql.startsWith("UPDATE threads SET subject"));
		expect(update?.params[0]).toBe("Hello ****");
		expect(calls.find((c) => /admin_logs/i.test(c.sql))).toBeUndefined();
	});
});

describe("editThreadSubject — happy path", () => {
	it("active author on open thread updates subject and bumps only its entity", async () => {
		const token = await createJwtForRole(0, 10);
		const { db, calls } = createMockDb({
			firstResults: dbRows({ authorId: 10, subject: "Old" }),
		});
		const env = makeEnv({ DB: db });
		const req = makeReq({ subject: "New title" }, token);
		const res = await editThreadSubject(req, env);

		expect(res.status).toBe(200);
		const json = (await res.json()) as { data: { id: number; updated: boolean } };
		expect(json.data).toEqual({ id: 5, updated: true });

		const update = calls.find((c) => c.sql.startsWith("UPDATE threads SET subject"));
		expect(update).toBeDefined();
		expect(update?.params).toEqual(["New title", 5]);

		expect(mockBumpMeta).toHaveBeenCalledTimes(1);
		expect(mockBumpMeta).toHaveBeenCalledWith(env, 5);
		expect(mockBumpList).not.toHaveBeenCalled();

		const adminLogCall = calls.find((c) => /admin_logs/i.test(c.sql));
		expect(adminLogCall).toBeUndefined();
	});

	it("moderator can edit a CLOSED thread (closed gate does not apply to mods)", async () => {
		const token = await createJwtForRole(3, 10);
		const { db } = createMockDb({
			firstResults: dbRows({
				authorId: 99,
				closed: 1,
				username: "alice",
				moderators: "alice",
				userRole: 3,
			}),
		});
		const env = makeEnv({ DB: db });
		const req = makeReq({ subject: "Moderator override" }, token);
		const res = await editThreadSubject(req, env);
		expect(res.status).toBe(200);
		expect(mockBumpMeta).toHaveBeenCalledWith(env, 5);
	});

	it("no-op when new subject equals existing subject after trim — no DB update, no bumps", async () => {
		const token = await createJwtForRole(0, 10);
		const { db, calls } = createMockDb({
			firstResults: dbRows({ authorId: 10, subject: "Same" }),
		});
		const env = makeEnv({ DB: db });
		const req = makeReq({ subject: "  Same  " }, token);
		const res = await editThreadSubject(req, env);
		expect(res.status).toBe(200);
		const json = (await res.json()) as { data: { id: number; updated: boolean } };
		expect(json.data).toEqual({ id: 5, updated: false });

		expect(calls.find((c) => c.sql.startsWith("UPDATE threads SET subject"))).toBeUndefined();
		expect(mockBumpMeta).not.toHaveBeenCalled();
		expect(mockBumpList).not.toHaveBeenCalled();
	});
});
