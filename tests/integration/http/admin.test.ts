import { describe, expect, test } from "bun:test";
import { dataCacheKey } from "../../../apps/worker/src/lib/cache/keys";
import {
	adminDelete,
	adminGet,
	adminPatch,
	adminPost,
	adminPut,
	createTestJwt,
	issueCapToken,
	workerPost,
} from "../setup";

describe("L2: Worker Admin API", () => {
	describe("GET /api/admin/forums", () => {
		test("returns 200 with forum list", async () => {
			const res = await adminGet("/api/admin/forums");
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data).toHaveProperty("data");
			expect(Array.isArray(data.data)).toBe(true);
		});
	});

	describe("GET /api/admin/forums/:id", () => {
		test("returns 404 for non-existent forum", async () => {
			const res = await adminGet("/api/admin/forums/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/admin/forums", () => {
		test("returns 400 for missing required fields", async () => {
			const res = await adminPost("/api/admin/forums", {});
			expect(res.status).toBe(400);
		});
	});

	describe("POST /api/admin/forums/reorder", () => {
		test("returns 400 for invalid body", async () => {
			const res = await adminPost("/api/admin/forums/reorder", {});
			expect(res.status).toBe(400);
		});
	});

	describe("POST /api/admin/forums/:id/merge", () => {
		test("returns 404 for non-existent forum", async () => {
			const res = await adminPost("/api/admin/forums/999999/merge", {
				targetForumId: 1,
			});
			expect([400, 404]).toContain(res.status);
		});
	});

	describe("PATCH /api/admin/forums/:id", () => {
		test("returns 404 for non-existent forum", async () => {
			const res = await adminPatch("/api/admin/forums/999999", {
				name: "Updated",
			});
			expect(res.status).toBe(404);
		});
	});

	describe("DELETE /api/admin/forums/:id", () => {
		test("returns 404 for non-existent forum", async () => {
			const res = await adminDelete("/api/admin/forums/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("GET /api/admin/threads", () => {
		test("returns 200 with thread list", async () => {
			const res = await adminGet("/api/admin/threads");
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data).toHaveProperty("data");
		});

		test("supports pagination", async () => {
			const res = await adminGet("/api/admin/threads?limit=5&offset=0");
			expect(res.status).toBe(200);
		});
	});

	describe("GET /api/admin/threads/:id", () => {
		test("returns 404 for non-existent thread", async () => {
			const res = await adminGet("/api/admin/threads/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("PATCH /api/admin/threads/:id", () => {
		test("returns 404 for non-existent thread", async () => {
			const res = await adminPatch("/api/admin/threads/999999", {
				sticky: true,
			});
			expect(res.status).toBe(404);
		});
	});

	describe("DELETE /api/admin/threads/:id", () => {
		test("returns 404 for non-existent thread", async () => {
			const res = await adminDelete("/api/admin/threads/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/admin/threads/batch-delete", () => {
		test("returns 400 for empty ids", async () => {
			const res = await adminPost("/api/admin/threads/batch-delete", {
				ids: [],
			});
			expect(res.status).toBe(400);
		});
	});

	describe("POST /api/admin/threads/batch-move", () => {
		test("returns 400 for missing params", async () => {
			const res = await adminPost("/api/admin/threads/batch-move", {});
			expect(res.status).toBe(400);
		});
	});

	describe("GET /api/admin/posts", () => {
		test("returns 200 with post list", async () => {
			const res = await adminGet("/api/admin/posts");
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data).toHaveProperty("data");
		});
	});

	describe("GET /api/admin/posts/:id", () => {
		test("returns 404 for non-existent post", async () => {
			const res = await adminGet("/api/admin/posts/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("PATCH /api/admin/posts/:id", () => {
		test("returns 404 for non-existent post", async () => {
			const res = await adminPatch("/api/admin/posts/999999", {
				content: "Updated",
			});
			expect(res.status).toBe(404);
		});
	});

	describe("DELETE /api/admin/posts/:id", () => {
		test("returns 404 for non-existent post", async () => {
			const res = await adminDelete("/api/admin/posts/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/admin/posts/batch-delete", () => {
		test("returns 400 for empty ids", async () => {
			const res = await adminPost("/api/admin/posts/batch-delete", {
				ids: [],
			});
			expect(res.status).toBe(400);
		});
	});

	describe("GET /api/admin/users", () => {
		test("returns 200 with user list", async () => {
			const res = await adminGet("/api/admin/users");
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data).toHaveProperty("data");
		});
	});

	describe("GET /api/admin/users/staff", () => {
		test("returns 200 with staff list", async () => {
			const res = await adminGet("/api/admin/users/staff");
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data).toHaveProperty("data");
		});
	});

	describe("GET /api/admin/users/batch", () => {
		test("requires ids parameter", async () => {
			const res = await adminGet("/api/admin/users/batch");
			expect(res.status).toBe(400);
		});

		test("returns users for valid ids", async () => {
			const res = await adminGet("/api/admin/users/batch?ids=1,2,3");
			expect(res.status).toBe(200);
		});
	});

	describe("GET /api/admin/users/:id", () => {
		test("returns 404 for non-existent user", async () => {
			const res = await adminGet("/api/admin/users/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("PATCH /api/admin/users/:id", () => {
		test("returns 404 for non-existent user", async () => {
			const res = await adminPatch("/api/admin/users/999999", {
				role: 1,
			});
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/admin/users/:id/ban", () => {
		test("returns 404 for non-existent user", async () => {
			const res = await adminPost("/api/admin/users/999999/ban", {
				reason: "Test",
			});
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/admin/users/:id/nuke", () => {
		test("returns 404 for non-existent user", async () => {
			const res = await adminPost("/api/admin/users/999999/nuke", {
				reason: "Test",
			});
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/admin/users/:id/purge", () => {
		test("returns 400 for missing confirm body", async () => {
			const res = await adminPost("/api/admin/users/999999/purge", {});
			expect(res.status).toBe(400);
			const data = await res.json();
			expect(data.error.code).toBe("INVALID_BODY");
		});

		test("returns 400 when confirm is not 'ok'", async () => {
			const res = await adminPost("/api/admin/users/999999/purge", { confirm: "no" });
			expect(res.status).toBe(400);
			const data = await res.json();
			expect(data.error.code).toBe("CONFIRM_MISMATCH");
		});

		test("returns 404 for non-existent user", async () => {
			const res = await adminPost("/api/admin/users/999999/purge", { confirm: "ok" });
			expect(res.status).toBe(404);
			const data = await res.json();
			expect(data.error.code).toBe("USER_NOT_FOUND");
		});
	});

	describe("POST /api/admin/users/:id/recalc-counters", () => {
		test("returns 404 for non-existent user", async () => {
			const res = await adminPost("/api/admin/users/999999/recalc-counters", {});
			expect(res.status).toBe(404);
		});
	});

	describe("GET /api/admin/users/:id/checkins", () => {
		test("returns 404 for non-existent user", async () => {
			const res = await adminGet("/api/admin/users/999999/checkins");
			expect(res.status).toBe(404);
		});
	});

	describe("PATCH /api/admin/users/:id/checkins/:dateLocal", () => {
		test("returns 400 for invalid calendar date", async () => {
			const res = await adminPatch("/api/admin/users/999999/checkins/2026-02-31", {
				checkedIn: true,
			});
			expect(res.status).toBe(400);
		});
	});

	describe("PATCH /api/admin/users/:id/checkins/streak", () => {
		test("returns 404 for non-existent user", async () => {
			const res = await adminPatch("/api/admin/users/999999/checkins/streak", {
				streakDays: 7,
			});
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/admin/users/batch-status", () => {
		test("returns 400 for missing params", async () => {
			const res = await adminPost("/api/admin/users/batch-status", {});
			expect(res.status).toBe(400);
		});
	});

	describe("POST /api/admin/users/batch-role", () => {
		test("returns 400 for missing params", async () => {
			const res = await adminPost("/api/admin/users/batch-role", {});
			expect(res.status).toBe(400);
		});
	});

	describe("POST /api/admin/users/batch-recalc-counters", () => {
		test("accepts empty ids array (recalcs all users)", async () => {
			const res = await adminPost("/api/admin/users/batch-recalc-counters", {
				ids: [],
			});
			expect(res.status).toBe(200);
		});
	});

	describe("POST /api/admin/statistics/recalc-forums", () => {
		test("recalculates forum stats", async () => {
			const res = await adminPost("/api/admin/statistics/recalc-forums", {});
			expect(res.status).toBe(200);
		});
	});

	describe("POST /api/admin/statistics/recalc-threads", () => {
		test("recalculates thread stats", async () => {
			const res = await adminPost("/api/admin/statistics/recalc-threads", {});
			expect(res.status).toBe(200);
		});
	});

	describe("POST /api/admin/statistics/recalc-users", () => {
		test("recalculates user stats", async () => {
			const res = await adminPost("/api/admin/statistics/recalc-users", {});
			expect(res.status).toBe(200);
		});
	});

	describe("POST /api/admin/statistics/recalc-post-forums", () => {
		test("advances the post-forums sync job", async () => {
			const res = await adminPost("/api/admin/statistics/recalc-post-forums", {});
			expect(res.status).toBe(200);
		});
	});

	describe("GET /api/admin/statistics/job/:kind", () => {
		test("reads the per-kind job snapshot without advancing", async () => {
			const res = await adminGet("/api/admin/statistics/job/forums");
			expect(res.status).toBe(200);
		});
	});

	describe("GET /api/admin/attachments", () => {
		test("returns 200 with attachment list", async () => {
			const res = await adminGet("/api/admin/attachments");
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data).toHaveProperty("data");
		});
	});

	describe("GET /api/admin/attachments/:id", () => {
		test("returns 404 for non-existent attachment", async () => {
			const res = await adminGet("/api/admin/attachments/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("DELETE /api/admin/attachments/:id", () => {
		test("returns 404 for non-existent attachment", async () => {
			const res = await adminDelete("/api/admin/attachments/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/admin/attachments/batch-delete", () => {
		test("returns 400 for empty ids", async () => {
			const res = await adminPost("/api/admin/attachments/batch-delete", {
				ids: [],
			});
			expect(res.status).toBe(400);
		});
	});

	describe("GET /api/admin/ip-bans", () => {
		test("returns 200 with IP ban list", async () => {
			const res = await adminGet("/api/admin/ip-bans");
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data).toHaveProperty("data");
		});
	});

	describe("GET /api/admin/ip-bans/check-ip", () => {
		test("checks IP status", async () => {
			const res = await adminGet("/api/admin/ip-bans/check-ip?ip=192.168.1.1");
			expect(res.status).toBe(200);
		});
	});

	describe("GET /api/admin/ip-bans/:id", () => {
		test("returns 404 for non-existent IP ban", async () => {
			const res = await adminGet("/api/admin/ip-bans/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/admin/ip-bans", () => {
		test("returns 400 for missing required fields", async () => {
			const res = await adminPost("/api/admin/ip-bans", {});
			expect(res.status).toBe(400);
		});
	});

	describe("PATCH /api/admin/ip-bans/:id", () => {
		test("returns 404 for non-existent IP ban", async () => {
			const res = await adminPatch("/api/admin/ip-bans/999999", {
				reason: "Updated",
			});
			expect(res.status).toBe(404);
		});
	});

	describe("DELETE /api/admin/ip-bans/:id", () => {
		test("returns 404 for non-existent IP ban", async () => {
			const res = await adminDelete("/api/admin/ip-bans/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/admin/ip-bans/batch-delete", () => {
		test("returns 400 for empty ids", async () => {
			const res = await adminPost("/api/admin/ip-bans/batch-delete", {
				ids: [],
			});
			expect(res.status).toBe(400);
		});
	});

	describe("GET /api/admin/censor-words", () => {
		test("returns 200 with censor word list", async () => {
			const res = await adminGet("/api/admin/censor-words");
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data).toHaveProperty("data");
		});
	});

	describe("GET /api/admin/censor-words/:id", () => {
		test("returns 404 for non-existent censor word", async () => {
			const res = await adminGet("/api/admin/censor-words/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/admin/censor-words", () => {
		test("returns 400 for missing required fields", async () => {
			const res = await adminPost("/api/admin/censor-words", {});
			expect(res.status).toBe(400);
		});
	});

	describe("POST /api/admin/censor-words/test", () => {
		test("requires content field", async () => {
			const res = await adminPost("/api/admin/censor-words/test", {
				text: "Hello world",
			});
			expect(res.status).toBe(400);
		});

		test("tests censor word matching with correct field", async () => {
			const res = await adminPost("/api/admin/censor-words/test", {
				content: "Hello world",
			});
			expect(res.status).toBe(200);
		});
	});

	describe("PATCH /api/admin/censor-words/:id", () => {
		test("returns 404 for non-existent censor word", async () => {
			const res = await adminPatch("/api/admin/censor-words/999999", {
				replacement: "***",
			});
			expect(res.status).toBe(404);
		});
	});

	describe("DELETE /api/admin/censor-words/:id", () => {
		test("returns 404 for non-existent censor word", async () => {
			const res = await adminDelete("/api/admin/censor-words/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/admin/censor-words/batch-delete", () => {
		test("returns 400 for empty ids", async () => {
			const res = await adminPost("/api/admin/censor-words/batch-delete", {
				ids: [],
			});
			expect(res.status).toBe(400);
		});
	});

	describe("GET /api/admin/stats", () => {
		test("returns 200 with admin stats", async () => {
			const res = await adminGet("/api/admin/stats");
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data).toHaveProperty("data");
		});
	});

	describe("GET /api/admin/settings", () => {
		test("returns 200 with settings", async () => {
			const res = await adminGet("/api/admin/settings");
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data).toHaveProperty("data");
		});
	});

	describe("PUT /api/admin/settings", () => {
		test("updates settings", async () => {
			const res = await adminPut("/api/admin/settings", {
				settings: {},
			});
			expect([200, 400]).toContain(res.status);
		});
	});

	describe("GET /api/admin/reports", () => {
		test("returns 200 with report list", async () => {
			const res = await adminGet("/api/admin/reports");
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data).toHaveProperty("data");
		});
	});

	describe("GET /api/admin/reports/:id", () => {
		test("returns 404 for non-existent report", async () => {
			const res = await adminGet("/api/admin/reports/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("PATCH /api/admin/reports/:id", () => {
		test("returns 404 for non-existent report", async () => {
			const res = await adminPatch("/api/admin/reports/999999", {
				status: "resolved",
			});
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/admin/reports/batch-delete", () => {
		test("returns 400 for empty ids", async () => {
			const res = await adminPost("/api/admin/reports/batch-delete", {
				ids: [],
			});
			expect(res.status).toBe(400);
		});
	});

	describe("Reports lifecycle (thread + user)", () => {
		test("submit → list → get → patch → batch-delete", async () => {
			const reporterJwt = await createTestJwt(100, 0);

			const threadRes = await workerPost(
				"/api/v1/reports",
				{
					type: "thread",
					targetId: 662174,
					reason: "垃圾广告",
					capToken: await issueCapToken(),
				},
				reporterJwt,
			);
			let threadReportId: number | null = null;
			if (threadRes.status === 201) {
				const body = (await threadRes.json()) as { data: { id: number; type: string } };
				expect(body.data.type).toBe("thread");
				threadReportId = body.data.id;
			} else {
				expect(threadRes.status).toBe(400);
				const body = (await threadRes.json()) as { error?: { code?: string } };
				expect(body.error?.code).toBe("DUPLICATE_REPORT");
			}

			const userRes = await workerPost(
				"/api/v1/reports",
				{
					type: "user",
					targetId: 64495,
					reason: "人身攻击",
					capToken: await issueCapToken(),
				},
				reporterJwt,
			);
			let userReportId: number | null = null;
			if (userRes.status === 201) {
				const body = (await userRes.json()) as { data: { id: number; type: string } };
				expect(body.data.type).toBe("user");
				userReportId = body.data.id;
			} else {
				expect(userRes.status).toBe(400);
				const body = (await userRes.json()) as { error?: { code?: string } };
				expect(body.error?.code).toBe("DUPLICATE_REPORT");
			}

			const listThreadRes = await adminGet(
				"/api/admin/reports?type=thread&reporterId=100&limit=50",
			);
			expect(listThreadRes.status).toBe(200);
			const listThread = (await listThreadRes.json()) as {
				data: Array<{
					id: number;
					type: string;
					targetId: number;
					threadId: number | null;
					targetTitle: string | null;
					targetName: string | null;
				}>;
			};
			const threadHit = listThread.data.find((r) => r.targetId === 662174 && r.type === "thread");
			expect(threadHit).toBeDefined();
			expect(threadHit?.threadId).toBe(662174);
			expect(threadHit?.targetTitle).toBe("L3 navigation thread");
			expect(threadHit?.targetName).toBeNull();
			if (threadReportId === null) threadReportId = threadHit?.id ?? null;
			expect(threadReportId).not.toBeNull();

			const listUserRes = await adminGet("/api/admin/reports?type=user&reporterId=100&limit=50");
			expect(listUserRes.status).toBe(200);
			const listUser = (await listUserRes.json()) as {
				data: Array<{
					id: number;
					type: string;
					targetId: number;
					threadId: number | null;
					targetTitle: string | null;
					targetName: string | null;
				}>;
			};
			const userHit = listUser.data.find((r) => r.targetId === 64495 && r.type === "user");
			expect(userHit).toBeDefined();
			expect(userHit?.threadId).toBeNull();
			expect(userHit?.targetTitle).toBeNull();
			expect(userHit?.targetName).toBe("e2eprofile");
			if (userReportId === null) userReportId = userHit?.id ?? null;
			expect(userReportId).not.toBeNull();

			const detailRes = await adminGet(`/api/admin/reports/${threadReportId}`);
			expect(detailRes.status).toBe(200);
			const detail = (await detailRes.json()) as {
				data: {
					id: number;
					type: string;
					threadId: number | null;
					targetTitle: string | null;
					targetName: string | null;
				};
			};
			expect(detail.data.id).toBe(threadReportId);
			expect(detail.data.type).toBe("thread");
			expect(detail.data.threadId).toBe(662174);
			expect(detail.data.targetTitle).toBe("L3 navigation thread");
			expect(detail.data.targetName).toBeNull();

			const userDetailRes = await adminGet(`/api/admin/reports/${userReportId}`);
			expect(userDetailRes.status).toBe(200);
			const userDetail = (await userDetailRes.json()) as {
				data: {
					id: number;
					type: string;
					threadId: number | null;
					targetTitle: string | null;
					targetName: string | null;
				};
			};
			expect(userDetail.data.id).toBe(userReportId);
			expect(userDetail.data.type).toBe("user");
			expect(userDetail.data.threadId).toBeNull();
			expect(userDetail.data.targetTitle).toBeNull();
			expect(userDetail.data.targetName).toBe("e2eprofile");

			const patchRes = await adminPatch(`/api/admin/reports/${threadReportId}`, {
				status: "resolved",
				handlerId: 1,
				handlerName: "admin",
			});
			expect(patchRes.status).toBe(200);
			const patched = (await patchRes.json()) as {
				data: { status: string; handlerId: number | null; handlerName: string };
			};
			expect(patched.data.status).toBe("resolved");
			expect(patched.data.handlerId).toBe(1);
			expect(patched.data.handlerName).toBe("admin");

			const ids = [threadReportId, userReportId].filter((id): id is number => id !== null);
			expect(ids.length).toBeGreaterThan(0);
			const cleanupRes = await adminPost("/api/admin/reports/batch-delete", { ids });
			expect(cleanupRes.status).toBe(200);

			const key = await dataCacheKey(
				"admin:display",
				{
					resource: "reports",
					operation: "detail",
					id: threadReportId,
				},
				"admin",
			);
			const eviction = await adminPost("/api/admin/kv/delete", { family: "admin:display", key });
			expect(eviction.status).toBe(200);
			expect(((await eviction.json()) as { data: { outcome: string } }).data.outcome).toBe(
				"deleted",
			);
			const verifyRes = await adminGet(`/api/admin/reports/${threadReportId}`);
			expect(verifyRes.status).toBe(404);
		});
	});

	describe("GET /api/admin/admin-logs", () => {
		test("returns 200 with admin log list", async () => {
			const res = await adminGet("/api/admin/admin-logs");
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data).toHaveProperty("data");
		});
	});

	describe("GET /api/admin/admin-logs/:id", () => {
		test("returns 404 for non-existent log", async () => {
			const res = await adminGet("/api/admin/admin-logs/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("F3-a audit lifecycle (user.ban + report.resolve)", () => {
		test("user.ban writes a user.ban admin_logs row that the list API surfaces", async () => {
			const beforeRes = await adminGet("/api/admin/admin-logs?action=user.ban&limit=1");
			expect(beforeRes.status).toBe(200);
			const before = (await beforeRes.json()) as {
				data: Array<{ id: number; targetId: number | null }>;
			};
			const beforeTopId = before.data[0]?.id ?? 0;

			const banRes = await adminPost("/api/admin/users/100/ban", { deleteContent: false });
			expect(banRes.status).toBe(200);
			const banBody = (await banRes.json()) as { data: { banned: boolean } };
			expect(banBody.data.banned).toBe(true);

			try {
				let hit:
					| { id: number; action: string; targetId: number | null; targetType: string }
					| undefined;
				for (let i = 0; i < 5 && !hit; i++) {
					const res = await adminGet("/api/admin/admin-logs?action=user.ban&limit=10");
					expect(res.status).toBe(200);
					const body = (await res.json()) as {
						data: Array<{
							id: number;
							action: string;
							targetId: number | null;
							targetType: string;
						}>;
					};
					hit = body.data.find((row) => row.id > beforeTopId && row.targetId === 100);
					if (!hit) await new Promise((r) => setTimeout(r, 100));
				}
				expect(hit).toBeDefined();
				expect(hit?.action).toBe("user.ban");
				expect(hit?.targetType).toBe("user");
				expect(hit?.targetId).toBe(100);
			} finally {
				await adminPost("/api/admin/users/100/unban", {});
			}
		});

		test("report.resolve writes a report.resolve admin_logs row that the list API surfaces", async () => {
			const reporterJwt = await createTestJwt(100, 0);

			const submitRes = await workerPost(
				"/api/v1/reports",
				{
					type: "thread",
					targetId: 662174,
					reason: "垃圾广告",
					capToken: await issueCapToken(),
				},
				reporterJwt,
			);
			let reportId: number | null = null;
			if (submitRes.status === 201) {
				const body = (await submitRes.json()) as { data: { id: number } };
				reportId = body.data.id;
			} else {
				expect(submitRes.status).toBe(400);
				const errBody = (await submitRes.json()) as { error?: { code?: string } };
				expect(errBody.error?.code).toBe("DUPLICATE_REPORT");
				const listRes = await adminGet("/api/admin/reports?type=thread&reporterId=100&limit=50");
				expect(listRes.status).toBe(200);
				const list = (await listRes.json()) as {
					data: Array<{
						id: number;
						targetId: number;
						type: string;
						status: string;
					}>;
				};
				const candidates = list.data.filter((r) => r.type === "thread" && r.targetId === 662174);
				reportId = (candidates.find((r) => r.status === "pending") ?? candidates[0])?.id ?? null;
			}
			expect(reportId).not.toBeNull();
			const finalReportId = reportId as number;

			const beforeRes = await adminGet("/api/admin/admin-logs?action=report.resolve&limit=1");
			expect(beforeRes.status).toBe(200);
			const before = (await beforeRes.json()) as {
				data: Array<{ id: number; targetId: number | null }>;
			};
			const beforeTopId = before.data[0]?.id ?? 0;

			try {
				const patchRes = await adminPatch(`/api/admin/reports/${finalReportId}`, {
					status: "resolved",
					handlerId: 1,
					handlerName: "admin",
				});
				expect(patchRes.status).toBe(200);

				let hit:
					| { id: number; action: string; targetId: number | null; targetType: string }
					| undefined;
				for (let i = 0; i < 5 && !hit; i++) {
					const res = await adminGet("/api/admin/admin-logs?action=report.resolve&limit=10");
					expect(res.status).toBe(200);
					const body = (await res.json()) as {
						data: Array<{
							id: number;
							action: string;
							targetId: number | null;
							targetType: string;
						}>;
					};
					hit = body.data.find((row) => row.id > beforeTopId && row.targetId === finalReportId);
					if (!hit) await new Promise((r) => setTimeout(r, 100));
				}
				expect(hit).toBeDefined();
				expect(hit?.action).toBe("report.resolve");
				expect(hit?.targetType).toBe("report");
				expect(hit?.targetId).toBe(finalReportId);
			} finally {
				await adminPost("/api/admin/reports/batch-delete", { ids: [finalReportId] });
			}
		});

		test("thread.update writes a thread.update admin_logs row that the list API surfaces", async () => {
			const getRes = await adminGet("/api/admin/threads/662174");
			expect(getRes.status).toBe(200);
			const thread = (await getRes.json()) as { data: { sticky: number } };
			const originalSticky = thread.data.sticky;
			const newSticky = originalSticky === 0 ? 1 : 0;

			const beforeRes = await adminGet("/api/admin/admin-logs?action=thread.update&limit=1");
			expect(beforeRes.status).toBe(200);
			const before = (await beforeRes.json()) as {
				data: Array<{ id: number; targetId: number | null }>;
			};
			const beforeTopId = before.data[0]?.id ?? 0;

			try {
				const patchRes = await adminPatch("/api/admin/threads/662174", { sticky: newSticky });
				expect(patchRes.status).toBe(200);

				let hit:
					| { id: number; action: string; targetId: number | null; targetType: string }
					| undefined;
				for (let i = 0; i < 5 && !hit; i++) {
					const res = await adminGet("/api/admin/admin-logs?action=thread.update&limit=10");
					expect(res.status).toBe(200);
					const body = (await res.json()) as {
						data: Array<{
							id: number;
							action: string;
							targetId: number | null;
							targetType: string;
						}>;
					};
					hit = body.data.find((row) => row.id > beforeTopId && row.targetId === 662174);
					if (!hit) await new Promise((r) => setTimeout(r, 100));
				}
				expect(hit).toBeDefined();
				expect(hit?.action).toBe("thread.update");
				expect(hit?.targetType).toBe("thread");
				expect(hit?.targetId).toBe(662174);
			} finally {
				await adminPatch("/api/admin/threads/662174", { sticky: originalSticky });
			}
		});
	});

	describe("GET /api/admin/announcements", () => {
		test("returns 200 with announcement list", async () => {
			const res = await adminGet("/api/admin/announcements");
			expect(res.status).toBe(200);
			const data = await res.json();
			expect(data).toHaveProperty("data");
		});
	});

	describe("GET /api/admin/announcements/:id", () => {
		test("returns 404 for non-existent announcement", async () => {
			const res = await adminGet("/api/admin/announcements/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/admin/announcements", () => {
		test("returns 400 for missing required fields", async () => {
			const res = await adminPost("/api/admin/announcements", {});
			expect(res.status).toBe(400);
		});
	});

	describe("PATCH /api/admin/announcements/:id", () => {
		test("returns 404 for non-existent announcement", async () => {
			const res = await adminPatch("/api/admin/announcements/999999", {
				title: "Updated",
			});
			expect(res.status).toBe(404);
		});
	});

	describe("DELETE /api/admin/announcements/:id", () => {
		test("returns 404 for non-existent announcement", async () => {
			const res = await adminDelete("/api/admin/announcements/999999");
			expect(res.status).toBe(404);
		});
	});

	describe("POST /api/admin/announcements/batch-delete", () => {
		test("returns 400 for empty ids", async () => {
			const res = await adminPost("/api/admin/announcements/batch-delete", {
				ids: [],
			});
			expect(res.status).toBe(400);
		});
	});

	describe("F3-c audit lifecycle (ip_ban create + delete)", () => {
		test("ip_ban.create then ip_ban.delete each surface in admin-logs", async () => {
			const lastOctet = (Date.now() % 250) + 2;
			const uniqueIp = `198.51.100.${lastOctet}`;

			const beforeCreateRes = await adminGet("/api/admin/admin-logs?action=ip_ban.create&limit=1");
			expect(beforeCreateRes.status).toBe(200);
			const beforeCreate = (await beforeCreateRes.json()) as {
				data: Array<{ id: number }>;
			};
			const beforeCreateTopId = beforeCreate.data[0]?.id ?? 0;

			const beforeDeleteRes = await adminGet("/api/admin/admin-logs?action=ip_ban.delete&limit=1");
			expect(beforeDeleteRes.status).toBe(200);
			const beforeDelete = (await beforeDeleteRes.json()) as {
				data: Array<{ id: number }>;
			};
			const beforeDeleteTopId = beforeDelete.data[0]?.id ?? 0;

			const createRes = await adminPost("/api/admin/ip-bans", {
				ip: uniqueIp,
				reason: "F3-c L2 audit chain test",
			});
			expect(createRes.status).toBe(201);
			const created = (await createRes.json()) as { data: { id: number } };
			const newId = created.data.id;

			try {
				let createHit:
					| { id: number; action: string; targetId: number | null; targetType: string }
					| undefined;
				for (let i = 0; i < 5 && !createHit; i++) {
					const res = await adminGet("/api/admin/admin-logs?action=ip_ban.create&limit=10");
					expect(res.status).toBe(200);
					const body = (await res.json()) as {
						data: Array<{
							id: number;
							action: string;
							targetId: number | null;
							targetType: string;
						}>;
					};
					createHit = body.data.find((row) => row.id > beforeCreateTopId && row.targetId === newId);
					if (!createHit) await new Promise((r) => setTimeout(r, 100));
				}
				expect(createHit).toBeDefined();
				expect(createHit?.action).toBe("ip_ban.create");
				expect(createHit?.targetType).toBe("ip_ban");
				expect(createHit?.targetId).toBe(newId);
			} finally {
				const delRes = await adminDelete(`/api/admin/ip-bans/${newId}`);
				expect(delRes.status).toBe(200);
			}

			let deleteHit:
				| { id: number; action: string; targetId: number | null; targetType: string }
				| undefined;
			for (let i = 0; i < 5 && !deleteHit; i++) {
				const res = await adminGet("/api/admin/admin-logs?action=ip_ban.delete&limit=10");
				expect(res.status).toBe(200);
				const body = (await res.json()) as {
					data: Array<{
						id: number;
						action: string;
						targetId: number | null;
						targetType: string;
					}>;
				};
				deleteHit = body.data.find((row) => row.id > beforeDeleteTopId && row.targetId === newId);
				if (!deleteHit) await new Promise((r) => setTimeout(r, 100));
			}
			expect(deleteHit).toBeDefined();
			expect(deleteHit?.action).toBe("ip_ban.delete");
			expect(deleteHit?.targetType).toBe("ip_ban");
			expect(deleteHit?.targetId).toBe(newId);
		});
	});
});
