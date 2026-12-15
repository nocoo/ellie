import "./_helpers/setup";

import { describe, expect, test } from "bun:test";
import { computeCodeHmac } from "../../../apps/worker/src/lib/email-verify";
import { createJwt } from "../../../apps/worker/src/lib/jwt";
import { cleanupOrphanUploads } from "../../../apps/worker/src/lib/upload-objects";
import { createTestEnv, workerFetch } from "./_helpers/env";

const json = (env: { API_KEY: string }, method: string, path: string, body: unknown) =>
	workerFetch(env, path, {
		method,
		headers: { "Content-Type": "application/json", "X-API-Key": env.API_KEY },
		body: JSON.stringify(body),
	});

describe("L2-fast: POST /api/v1/threads", () => {
	test("missing JWT → 401", async () => {
		const env = createTestEnv();
		const res = await json(env, "POST", "/api/v1/threads", {
			forumId: 1,
			title: "x",
			content: "y",
		});
		expect(res.status).toBe(401);
	});
});

describe("L2-fast: POST /api/v1/posts", () => {
	test("missing JWT → 401", async () => {
		const env = createTestEnv();
		const res = await json(env, "POST", "/api/v1/posts", {
			threadId: 1,
			content: "hi",
		});
		expect(res.status).toBe(401);
	});
});

describe("L2-fast: PATCH /api/v1/users/me", () => {
	test("missing JWT → 401", async () => {
		const env = createTestEnv();
		const res = await json(env, "PATCH", "/api/v1/users/me", { displayName: "x" });
		expect(res.status).toBe(401);
	});
});

describe("L2-fast: POST /api/v1/users/me/password", () => {
	test("missing JWT → 401", async () => {
		const env = createTestEnv();
		const res = await json(env, "POST", "/api/v1/users/me/password", {
			oldPassword: "x",
			newPassword: "y",
		});
		expect(res.status).toBe(401);
	});
});

describe("L2-fast: DELETE /api/v1/me/posts/:id", () => {
	test("missing JWT → 401", async () => {
		const env = createTestEnv();
		const res = await workerFetch(env, "/api/v1/me/posts/1", {
			method: "DELETE",
			headers: { "X-API-Key": env.API_KEY },
		});
		expect(res.status).toBe(401);
	});
});

describe("L2-fast: DELETE /api/v1/me/threads/:id", () => {
	test("missing JWT → 401", async () => {
		const env = createTestEnv();
		const res = await workerFetch(env, "/api/v1/me/threads/1", {
			method: "DELETE",
			headers: { "X-API-Key": env.API_KEY },
		});
		expect(res.status).toBe(401);
	});
});

describe("L2-fast: POST /api/v1/users/me/email/verify", () => {
	test("atomically enforces 5-attempt lockout under concurrent wrong codes", async () => {
		const env = createTestEnv();
		const now = Math.floor(Date.now() / 1000);
		env._sqlite
			.prepare(
				"INSERT INTO users (id, username, email, email_normalized, role, status, email_verified_at) VALUES (7, 'alice', '', '', 0, 0, 0)",
			)
			.run();
		const hmac = await computeCodeHmac(
			env.EMAIL_VERIFY_HMAC_KEY as string,
			7,
			"alice@example.com",
			"654321",
		);
		env._sqlite
			.prepare(
				"INSERT INTO email_verification_codes (user_id, code_hmac, pending_email, pending_email_normalized, attempts, expires_at, last_sent_at) VALUES (7, ?, 'alice@example.com', 'alice@example.com', 0, ?, ?)",
			)
			.run(hmac, now + 900, now);

		const jwt = await createJwt({ userId: 7, role: 0, exp: now + 3600 }, env.JWT_SECRET);
		const results = await Promise.all(
			Array.from({ length: 8 }, (_, idx) =>
				workerFetch(env, "/api/v1/users/me/email/verify", {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"X-API-Key": env.API_KEY,
						Authorization: `Bearer ${jwt}`,
					},
					body: JSON.stringify({
						email: "alice@example.com",
						code: String(idx).padStart(6, "0"),
					}),
				}),
			),
		);
		const codes = (await Promise.all(results.map((r) => r.json()))).map(
			(b) => (b as { error: { code: string } }).error.code,
		);
		expect(codes.filter((c) => c === "CODE_INVALID")).toHaveLength(4);
		expect(codes.filter((c) => c === "CODE_LOCKED")).toHaveLength(4);

		const rightAfterLock = await workerFetch(env, "/api/v1/users/me/email/verify", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"X-API-Key": env.API_KEY,
				Authorization: `Bearer ${jwt}`,
			},
			body: JSON.stringify({ email: "alice@example.com", code: "654321" }),
		});
		expect(rightAfterLock.status).toBe(403);
		expect(((await rightAfterLock.json()) as { error: { code: string } }).error.code).toBe(
			"CODE_LOCKED",
		);
	});
});

describe("L2-fast: POST /api/v1/upload lifecycle, ownership & cleanup", () => {
	const makeJpegForm = (purpose: string) => {
		const buf = new Uint8Array(64);
		buf.set([0xff, 0xd8, 0xff], 0);
		const fd = new FormData();
		fd.append("file", new File([buf.buffer], "a.jpg", { type: "image/jpeg" }));
		fd.append("purpose", purpose);
		return fd;
	};

	test("blocks cross-user pending post-image hijack, commits on owner post, reclaims old avatar, and cleans orphans", async () => {
		const env = createTestEnv();
		const now = Math.floor(Date.now() / 1000);
		env._sqlite
			.prepare(
				"INSERT INTO users (id, username, email, email_normalized, role, status, email_verified_at, avatar_path, reg_date) VALUES (10, 'alice', 'a@example.com', 'a@example.com', 0, 0, ?, '', ?)",
			)
			.run(now, now);
		env._sqlite
			.prepare(
				"INSERT INTO users (id, username, email, email_normalized, role, status, email_verified_at, avatar_path, reg_date) VALUES (20, 'bob', 'b@example.com', 'b@example.com', 0, 0, ?, '', ?)",
			)
			.run(now, now);
		env._sqlite
			.prepare(
				"INSERT INTO forums (id, name, status, visibility, thread_types_enabled, thread_types_required) VALUES (1, 'General', 1, 'public', 0, 0)",
			)
			.run();

		const aliceJwt = await createJwt({ userId: 10, role: 0, exp: now + 3600 }, env.JWT_SECRET);
		const bobJwt = await createJwt({ userId: 20, role: 0, exp: now + 3600 }, env.JWT_SECRET);

		const up1 = await workerFetch(env, "/api/v1/upload", {
			method: "POST",
			headers: { "X-API-Key": env.API_KEY, Authorization: `Bearer ${aliceJwt}` },
			body: makeJpegForm("post-image"),
		});
		expect(up1.status).toBe(200);
		const { url: imgUrl, path: imgKey } = (
			(await up1.json()) as { data: { url: string; path: string } }
		).data;

		const bobHijack = await workerFetch(env, "/api/v1/threads", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"X-API-Key": env.API_KEY,
				Authorization: `Bearer ${bobJwt}`,
			},
			body: JSON.stringify({ forumId: 1, subject: "Hijack", content: `<img src="${imgUrl}">` }),
		});
		expect(bobHijack.status).toBe(403);

		const alicePost = await workerFetch(env, "/api/v1/threads", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"X-API-Key": env.API_KEY,
				Authorization: `Bearer ${aliceJwt}`,
			},
			body: JSON.stringify({ forumId: 1, subject: "Mine", content: `<img src="${imgUrl}">` }),
		});
		expect(alicePost.status).toBe(201);
		const row = env._sqlite
			.prepare("SELECT status FROM upload_objects WHERE object_key = ?")
			.get(imgKey) as { status: string };
		expect(row.status).toBe("committed");

		const orphanUp = await workerFetch(env, "/api/v1/upload", {
			method: "POST",
			headers: { "X-API-Key": env.API_KEY, Authorization: `Bearer ${aliceJwt}` },
			body: makeJpegForm("post-image"),
		});
		expect(orphanUp.status).toBe(200);
		const orphanKey = ((await orphanUp.json()) as { data: { path: string } }).data.path;
		env._sqlite
			.prepare("UPDATE upload_objects SET expires_at = ? WHERE object_key = ?")
			.run(now - 1, orphanKey);

		const cleanup = await cleanupOrphanUploads(env, now);
		expect(cleanup.deletedCount).toBe(1);
		expect(await env.R2.get(orphanKey)).toBeNull();

		const av1 = await workerFetch(env, "/api/v1/upload", {
			method: "POST",
			headers: { "X-API-Key": env.API_KEY, Authorization: `Bearer ${aliceJwt}` },
			body: makeJpegForm("avatar"),
		});
		const av1Key = ((await av1.json()) as { data: { path: string } }).data.path;
		expect(await env.R2.get(av1Key)).not.toBeNull();

		const av2 = await workerFetch(env, "/api/v1/upload", {
			method: "POST",
			headers: { "X-API-Key": env.API_KEY, Authorization: `Bearer ${aliceJwt}` },
			body: makeJpegForm("avatar"),
		});
		const av2Key = ((await av2.json()) as { data: { path: string } }).data.path;
		expect(await env.R2.get(av1Key)).toBeNull();
		expect(await env.R2.get(av2Key)).not.toBeNull();
	});
});
