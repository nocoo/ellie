// Unit tests for `apps/worker/src/handlers/admin/kv.ts`.

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../src/lib/adminLog", async () => {
	const actual = await vi.importActual<typeof import("../../../../src/lib/adminLog")>(
		"../../../../src/lib/adminLog",
	);
	return {
		...actual,
		writeAdminLog: vi.fn(async () => {}),
	};
});

vi.mock("../../../../src/lib/cache/invalidate", async () => {
	const actual = await vi.importActual<typeof import("../../../../src/lib/cache/invalidate")>(
		"../../../../src/lib/cache/invalidate",
	);
	return {
		...actual,
		bumpForumTreeGen: vi.fn(async () => "newgen-tree"),
		bumpThreadListGen: vi.fn(async (_e: unknown, fid: number) => `newgen-tl-${fid}`),
		bumpThreadListGenAll: vi.fn(async () => "newgen-tl-all"),
		bumpThreadMetaGen: vi.fn(async () => "newgen-tm"),
		bumpPostListGen: vi.fn(async () => "newgen-pl"),
		bumpDigestGen: vi.fn(async () => "newgen-digest"),
	};
});

import * as kv from "../../../../src/handlers/admin/kv";
import { writeAdminLog } from "../../../../src/lib/adminLog";
import {
	bumpDigestGen,
	bumpForumTreeGen,
	bumpThreadListGen,
	bumpThreadListGenAll,
} from "../../../../src/lib/cache/invalidate";
import { createAdminRequest, createMockKV, makeEnv } from "../../../helpers";

const mockAudit = writeAdminLog as ReturnType<typeof vi.fn>;
const mockBumpTree = bumpForumTreeGen as ReturnType<typeof vi.fn>;
const mockBumpTLForum = bumpThreadListGen as ReturnType<typeof vi.fn>;
const mockBumpTLAll = bumpThreadListGenAll as ReturnType<typeof vi.fn>;
const mockBumpDigest = bumpDigestGen as ReturnType<typeof vi.fn>;

beforeEach(() => {
	vi.clearAllMocks();
});

function refreshRequest(body: unknown): Request {
	return createAdminRequest("POST", "/api/admin/kv/refresh", body);
}

describe("admin/kv — refresh dispatcher", () => {
	it("rejects mismatched action.kind for the family", async () => {
		const env = makeEnv();
		const res = await kv.refresh(
			refreshRequest({ family: "forum:tree:v2", action: { kind: "bump-digest" } }),
			env,
		);
		expect(res.status).toBe(400);
		const body = (await res.json()) as { error: { code: string } };
		expect(body.error.code).toBe("KV_ACTION_MISMATCH");
		expect(mockBumpTree).not.toHaveBeenCalled();
	});

	it("treats '!unavailable' generation bump as a failed group invalidate", async () => {
		mockBumpTree.mockResolvedValueOnce("!unavailable");
		const env = makeEnv();
		const res = await kv.refresh(
			refreshRequest({ family: "forum:tree:v2", action: { kind: "bump-forum-tree" } }),
			env,
		);
		expect(res.status).toBe(200);
		const body = (await res.json()) as {
			data: { ok: boolean; outcome: string; error?: { code: string } };
		};
		expect(body.data.ok).toBe(false);
		expect(body.data.outcome).toBe("failed");
		expect(body.data.error?.code).toBe("KV_INVALIDATE_UNAVAILABLE");
	});

	it("bump-forum-tree calls bumpForumTreeGen and audits", async () => {
		const env = makeEnv();
		const res = await kv.refresh(
			refreshRequest({ family: "forum:tree:v2", action: { kind: "bump-forum-tree" } }),
			env,
		);
		expect(res.status).toBe(200);
		expect(mockBumpTree).toHaveBeenCalledOnce();
		const body = (await res.json()) as { data: { newGen: string; outcome: string } };
		expect(body.data.newGen).toBe("newgen-tree");
		expect(body.data.outcome).toBe("invalidated");
		expect(mockAudit).toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
			expect.objectContaining({ action: "kv.bump_gen", targetType: "kv_family" }),
		);
	});

	it("rejects management actions for retired summary KV family", async () => {
		const env = makeEnv();
		const res = await kv.refresh(
			refreshRequest({
				family: "forum:summary:v2",
				action: { kind: "bump-forum-summary" },
			}),
			env,
		);
		expect(res.status).toBe(404);
		expect(mockAudit).not.toHaveBeenCalled();
	});

	it("bump-thread-list-forum requires forumId integer > 0", async () => {
		const env = makeEnv();
		const bad = await kv.refresh(
			refreshRequest({
				family: "gen:thread:list:per-forum",
				action: { kind: "bump-thread-list-forum" },
			}),
			env,
		);
		expect(bad.status).toBe(400);
		expect(mockBumpTLForum).not.toHaveBeenCalled();
		const good = await kv.refresh(
			refreshRequest({
				family: "gen:thread:list:per-forum",
				action: { kind: "bump-thread-list-forum", forumId: 7 },
			}),
			env,
		);
		expect(good.status).toBe(200);
		expect(mockBumpTLForum).toHaveBeenCalledWith(expect.anything(), 7);
		expect(mockAudit).toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
			expect.objectContaining({ targetId: 7 }),
		);
	});

	it("bump-digest calls bumpDigestGen", async () => {
		const env = makeEnv();
		const res = await kv.refresh(
			refreshRequest({ family: "gen:digest", action: { kind: "bump-digest" } }),
			env,
		);
		expect(res.status).toBe(200);
		expect(mockBumpDigest).toHaveBeenCalledOnce();
	});

	it("dispatches bump-thread-list-all via gen:thread:list:all", async () => {
		const env = makeEnv();
		const res = await kv.refresh(
			refreshRequest({
				family: "gen:thread:list:all",
				action: { kind: "bump-thread-list-all" },
			}),
			env,
		);
		expect(res.status).toBe(200);
		expect(mockBumpTLAll).toHaveBeenCalledOnce();
	});

	it("delete-literal refuses keys whose family doesn't match", async () => {
		const env = makeEnv();
		const res = await kv.refresh(
			refreshRequest({
				family: "settings:all",
				action: { kind: "delete-literal", key: "public-stats" },
			}),
			env,
		);
		expect(res.status).toBe(400);
		const body = (await res.json()) as { error: { code: string } };
		expect(body.error.code).toBe("KV_KEY_FAMILY_MISMATCH");
	});

	it("delete-literal deletes the key and audits when family matches", async () => {
		const env = makeEnv({ KV: createMockKV({ "settings:all": '{"a":1}' }) });
		const res = await kv.refresh(
			refreshRequest({
				family: "settings:all",
				action: { kind: "delete-literal", key: "settings:all" },
			}),
			env,
		);
		expect(res.status).toBe(200);
		expect((env.KV.delete as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe("settings:all");
		expect(mockAudit).toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
			expect.objectContaining({ action: "kv.delete_key", targetType: "kv_key" }),
		);
	});

	it("delete-user-mini removes the live user:mini:v3 key", async () => {
		const env = makeEnv({
			KV: createMockKV({
				"user:mini:v3:42": '{"id":42,"username":"alice"}',
				"user:mini:v3:43": '{"id":43,"username":"bob"}',
			}),
		});
		const res = await kv.refresh(
			refreshRequest({
				family: "user:mini:v3",
				action: { kind: "delete-user-mini", userId: 42 },
			}),
			env,
		);
		expect(res.status).toBe(200);
		expect(await env.KV.get("user:mini:v3:42")).toBeNull();
		expect(await env.KV.get("user:mini:v3:43")).not.toBeNull();
	});

	it("rejects unknown family and unparseable body", async () => {
		const env = makeEnv();
		const resUnknown = await kv.refresh(
			refreshRequest({ family: "bogus:family", action: { kind: "bump-digest" } }),
			env,
		);
		expect(resUnknown.status).toBe(404);
		const reqBad = new Request("https://api.example.com/api/admin/kv/refresh", {
			method: "POST",
			headers: { "X-API-Key": "test-admin-api-key", "Content-Type": "application/json" },
			body: "not json",
		});
		expect((await kv.refresh(reqBad, env)).status).toBe(400);
	});

	it("validates per-thread bumpers, user ids, empty keys, and none families", async () => {
		const env = makeEnv();
		expect(
			(
				await kv.refresh(
					refreshRequest({ family: "gen:thread:meta", action: { kind: "bump-thread-meta" } }),
					env,
				)
			).status,
		).toBe(400);
		expect(
			(
				await kv.refresh(
					refreshRequest({
						family: "gen:thread:meta",
						action: { kind: "bump-thread-meta", threadId: 9 },
					}),
					env,
				)
			).status,
		).toBe(200);
		expect(
			(
				await kv.refresh(
					refreshRequest({
						family: "gen:post:list",
						action: { kind: "bump-post-list", threadId: 11 },
					}),
					env,
				)
			).status,
		).toBe(200);
		expect(
			(
				await kv.refresh(
					refreshRequest({
						family: "user:mini:v3",
						action: { kind: "delete-user-mini", userId: -1 },
					}),
					env,
				)
			).status,
		).toBe(400);
		expect(
			(
				await kv.refresh(
					refreshRequest({ family: "settings:all", action: { kind: "delete-literal", key: "" } }),
					env,
				)
			).status,
		).toBe(400);
		expect(
			(await kv.refresh(refreshRequest({ family: "refresh", action: { kind: "none" } }), env))
				.status,
		).toBe(400);
		expect(
			(await kv.refresh(refreshRequest({ action: { kind: "bump-digest" } }), env)).status,
		).toBe(400);
	});
});

describe("admin/kv — overview and snapshot", () => {
	it("returns empty overview before snapshot exists and captures on snapshot POST", async () => {
		const env = makeEnv({
			KV: createMockKV({
				"email_verify:1": JSON.stringify({ at: 1 }),
				"email_verify:2": JSON.stringify({ at: 2 }),
			}),
		});
		const emptyRes = await kv.overview(createAdminRequest("GET", "/api/admin/kv/overview"), env);
		expect(emptyRes.status).toBe(200);
		const emptyBody = (await emptyRes.json()) as {
			data: { observedAt: number | null; families: unknown[] };
		};
		expect(emptyBody.data.observedAt).toBeNull();
		expect(emptyBody.data.families).toEqual([]);

		const snapRes = await kv.snapshot(
			createAdminRequest("POST", "/api/admin/kv/snapshot", {}),
			env,
		);
		expect(snapRes.status).toBe(200);
		const snapBody = (await snapRes.json()) as {
			data: {
				observedAt: number;
				families: {
					family: string;
					count: number;
					countKind: string;
					presence: string;
					sampleKeys: string[];
					currentGens?: { name: string; value: string | null }[];
					footprint: { kind: string; bytes: number | null };
				}[];
			};
		};
		expect(typeof snapBody.data.observedAt).toBe("number");
		const settings = snapBody.data.families.find((f) => f.family === "settings:all");
		expect(settings?.presence).toBe("absent");
		expect(settings?.countKind).toBe("observed");
		expect(settings?.footprint).toEqual({ kind: "unknown", bytes: null });
		const onlineRow = snapBody.data.families.find((f) => f.family === "email_verify");
		expect(onlineRow?.count).toBe(2);
		expect(onlineRow?.sampleKeys.every((k) => k.startsWith("email_verify:u_"))).toBe(true);
		const tree = snapBody.data.families.find((f) => f.family === "forum:tree:v2");
		expect(tree?.currentGens?.[0].value).toBeNull();

		const afterRes = await kv.overview(createAdminRequest("GET", "/api/admin/kv/overview"), env);
		const afterBody = (await afterRes.json()) as { data: { observedAt: number | null } };
		expect(afterBody.data.observedAt).toBe(snapBody.data.observedAt);
	});
});

describe("admin/kv — per-entry delete vs group invalidate", () => {
	it("deletes only the target business key and does not bump a generation", async () => {
		const env = makeEnv({
			KV: createMockKV({
				"forum:tree:v2:anon:g1": '{"ok":true}',
				"forum:tree:v2:member:g1": '{"ok":true}',
			}),
		});
		const res = await kv.deleteEntry(
			createAdminRequest("POST", "/api/admin/kv/delete", {
				family: "forum:tree:v2",
				key: "forum:tree:v2:anon:g1",
			}),
			env,
		);
		expect(res.status).toBe(200);
		const body = (await res.json()) as { data: { outcome: string; deletedKeys: string[] } };
		expect(body.data.outcome).toBe("deleted");
		expect(body.data.deletedKeys).toEqual(["forum:tree:v2:anon:g1"]);
		expect(mockBumpTree).not.toHaveBeenCalled();
		expect(await env.KV.get("forum:tree:v2:anon:g1")).toBeNull();
		expect(await env.KV.get("forum:tree:v2:member:g1")).not.toBeNull();
	});

	it("refuses runtime-state keys and rejects invalid delete inputs", async () => {
		const env = makeEnv({ KV: createMockKV({ "refresh:supersecret": "1" }) });
		const refused = await kv.deleteEntry(
			createAdminRequest("POST", "/api/admin/kv/delete", {
				family: "refresh",
				key: "refresh:supersecret",
			}),
			env,
		);
		expect(refused.status).toBe(200);
		expect(((await refused.json()) as { data: { outcome: string } }).data.outcome).toBe(
			"not-allowed",
		);
		expect(await env.KV.get("refresh:supersecret")).toBe("1");

		expect(
			(await kv.deleteEntry(createAdminRequest("POST", "/api/admin/kv/delete", {}), env)).status,
		).toBe(400);
		expect(
			(
				await kv.deleteEntry(
					createAdminRequest("POST", "/api/admin/kv/delete", { family: "settings:all" }),
					env,
				)
			).status,
		).toBe(400);
		expect(
			(
				await kv.deleteEntry(
					createAdminRequest("POST", "/api/admin/kv/delete", { family: "missing", key: "k" }),
					env,
				)
			).status,
		).toBe(404);
		expect(
			(
				await kv.deleteEntry(
					createAdminRequest("POST", "/api/admin/kv/delete", {
						family: "settings:all",
						key: "forum:tree:v2:anon:g1",
					}),
					env,
				)
			).status,
		).toBe(400);
	});
});
