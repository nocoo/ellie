import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { create as createPost } from "../../../src/handlers/post";
import { create as createThread } from "../../../src/handlers/thread";
import { editMyPost } from "../../../src/handlers/user-content";
import type { Env } from "../../../src/lib/env";
import { handleUpload } from "../../../src/lib/upload";
import {
	cleanupOrphanUploads,
	extractPostImageKeys,
	isManagedAvatarKey,
	isManagedPostImageKey,
	PENDING_UPLOAD_TTL_SECONDS,
	reclaimReplacedAvatar,
	reservePendingUpload,
	UPLOAD_QUOTA,
} from "../../../src/lib/upload-objects";
import { INIT_SQL } from "../../../src/test-support/init-sql";
import { createJwtForRole, createMockCtx, createMockKV, createMockR2 } from "../../helpers";

const JPEG_SIG = [0xff, 0xd8, 0xff];

function makeJpegFile(size = 1024): File {
	const bytes = new Uint8Array(Math.max(size, JPEG_SIG.length));
	bytes.set(JPEG_SIG, 0);
	return new File([bytes.buffer], "img.jpg", { type: "image/jpeg" });
}

function makeUploadRequest(file: File, purpose: string): Request {
	const fd = new FormData();
	fd.append("file", file);
	fd.append("purpose", purpose);
	return new Request("https://example.com/api/v1/upload", { method: "POST", body: fd });
}

function createSqliteUploadFixture() {
	const sqlite = new DatabaseSync(":memory:");
	sqlite.exec(INIT_SQL);

	sqlite
		.prepare(
			"INSERT INTO users (id, username, email, email_normalized, role, status, email_verified_at, avatar_path, reg_date) VALUES (10, 'alice', 'a@example.com', 'a@example.com', 0, 0, 1700000000, '', 1700000000)",
		)
		.run();
	sqlite
		.prepare(
			"INSERT INTO users (id, username, email, email_normalized, role, status, email_verified_at, avatar_path, reg_date) VALUES (20, 'bob', 'b@example.com', 'b@example.com', 0, 0, 1700000000, '', 1700000000)",
		)
		.run();
	sqlite
		.prepare(
			"INSERT INTO forums (id, name, status, visibility, thread_types_enabled, thread_types_required) VALUES (1, 'General', 1, 'public', 0, 0)",
		)
		.run();

	function makeStmt(sql: string, params: SQLInputValue[] = []) {
		return {
			__sql: sql,
			bind: (...values: SQLInputValue[]) => makeStmt(sql, values),
			first: async () => sqlite.prepare(sql).get(...params) ?? null,
			all: async () => ({ success: true, results: sqlite.prepare(sql).all(...params), meta: {} }),
			run: async () => {
				const r = sqlite.prepare(sql).run(...params);
				return {
					success: true,
					results: [],
					meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) },
				};
			},
		};
	}

	const db = {
		prepare: vi.fn((sql: string) => makeStmt(sql)),
		batch: vi.fn(async (stmts: ReturnType<typeof makeStmt>[]) => {
			const results = [];
			for (const stmt of stmts) results.push(await stmt.run());
			return results;
		}),
	} as unknown as D1Database;

	const objects = new Map<string, ArrayBuffer>();
	const r2 = createMockR2({ objects });
	const env: Env = {
		API_KEY: "test-api-key",
		ADMIN_API_KEY: "test-admin-api-key",
		DB: db,
		ENVIRONMENT: "test",
		JWT_SECRET: "test-secret-key-for-jwt-hs256",
		KV: createMockKV(),
		R2: r2,
	};

	return { sqlite, env, r2, objects };
}

describe("upload-objects lifecycle, quotas, ownership, and cleanup", () => {
	it("validates managed keys and extracts deduplicated post-image keys from content", () => {
		const uuid1 = "550e8400-e29b-41d4-a716-446655440000";
		const uuid2 = "660e8400-e29b-41d4-a716-446655440001";
		expect(isManagedAvatarKey(`avatars/${uuid1}.jpg`)).toBe(true);
		expect(isManagedAvatarKey(`avatars/${uuid1}.png`)).toBe(true);
		expect(isManagedAvatarKey(`avatars/${uuid1}.gif`)).toBe(false);
		expect(isManagedAvatarKey("avatars/legacy.jpg")).toBe(false);
		expect(isManagedAvatarKey(`post-images/${uuid1}.jpg`)).toBe(false);

		expect(isManagedPostImageKey(`post-images/${uuid1}.webp`)).toBe(true);
		expect(isManagedPostImageKey(`post-images/${uuid1}.svg`)).toBe(false);

		const html = `<p><img src="/api/post-image/${uuid1}.JPG"><img src="/api/post-image/${uuid1}.jpg"><img src="/api/post-image/${uuid2}.png"><img src="/api/post-image/not-a-uuid.jpg"></p>`;
		expect(extractPostImageKeys(html)).toEqual([
			`post-images/${uuid1}.jpg`,
			`post-images/${uuid2}.png`,
		]);
	});

	it("enforces per-user pending count and byte quotas and allows new uploads once expired", async () => {
		const { sqlite, env } = createSqliteUploadFixture();
		try {
			const now = Math.floor(Date.now() / 1000);
			for (let i = 0; i < UPLOAD_QUOTA.maxPendingCount; i++) {
				const ok = await reservePendingUpload(env, {
					objectKey: `post-images/550e8400-e29b-41d4-a716-${String(i).padStart(12, "0")}.jpg`,
					ownerUserId: 10,
					purpose: "post-image",
					sizeBytes: 1024,
					contentType: "image/jpeg",
					now,
				});
				expect(ok).toBe(true);
			}

			const overCountRes = await handleUpload(
				makeUploadRequest(makeJpegFile(1024), "post-image"),
				env,
				createMockCtx(),
				10,
			);
			expect(overCountRes.status).toBe(429);
			expect(((await overCountRes.json()) as { error: { code: string } }).error.code).toBe(
				"UPLOAD_QUOTA_EXCEEDED",
			);

			// Another user still has their own independent quota.
			const otherUserRes = await handleUpload(
				makeUploadRequest(makeJpegFile(1024), "post-image"),
				env,
				createMockCtx(),
				20,
			);
			expect(otherUserRes.status).toBe(200);

			// Byte quota enforcement on user 20.
			const overBytes = await reservePendingUpload(env, {
				objectKey: "post-images/550e8400-e29b-41d4-a716-999999999999.jpg",
				ownerUserId: 20,
				purpose: "post-image",
				sizeBytes: UPLOAD_QUOTA.maxPendingBytes,
				contentType: "image/jpeg",
				now,
			});
			expect(overBytes).toBe(false);

			// Once user 10's pending records expire, user 10 can upload again.
			sqlite
				.prepare("UPDATE upload_objects SET expires_at = ? WHERE owner_user_id = 10")
				.run(now - 1);
			const afterExpiry = await handleUpload(
				makeUploadRequest(makeJpegFile(1024), "post-image"),
				env,
				createMockCtx(),
				10,
			);
			expect(afterExpiry.status).toBe(200);
		} finally {
			sqlite.close();
		}
	});

	it("allows only the owner to commit pending post-images in thread/post/edit and blocks hijacking or expired objects", async () => {
		const { sqlite, env } = createSqliteUploadFixture();
		try {
			const ctx = createMockCtx();
			const uploadRes = await handleUpload(
				makeUploadRequest(makeJpegFile(2048), "post-image"),
				env,
				ctx,
				10,
			);
			expect(uploadRes.status).toBe(200);
			const { url: imgUrl, path: imgKey } = (
				(await uploadRes.json()) as { data: { url: string; path: string } }
			).data;

			const bobJwt = await createJwtForRole(0, 20);
			const aliceJwt = await createJwtForRole(0, 10);

			// Bob attempts to hijack Alice's pending image when creating a thread -> 403 UPLOAD_FORBIDDEN
			const hijackThread = await createThread(
				new Request("https://example.com/api/v1/threads", {
					method: "POST",
					headers: { "Content-Type": "application/json", Authorization: `Bearer ${bobJwt}` },
					body: JSON.stringify({
						forumId: 1,
						subject: "Hijack attempt",
						content: `<p><img src="${imgUrl}"></p>`,
					}),
				}),
				env,
			);
			expect(hijackThread.status).toBe(403);
			expect(((await hijackThread.json()) as { error: { code: string } }).error.code).toBe(
				"UPLOAD_FORBIDDEN",
			);
			const stillPending = sqlite
				.prepare("SELECT status, target_id FROM upload_objects WHERE object_key = ?")
				.get(imgKey) as { status: string; target_id: number | null };
			expect(stillPending).toEqual({ status: "pending", target_id: null });

			// Alice creates a thread referencing her own pending image -> 201 and marked committed
			const aliceThread = await createThread(
				new Request("https://example.com/api/v1/threads", {
					method: "POST",
					headers: { "Content-Type": "application/json", Authorization: `Bearer ${aliceJwt}` },
					body: JSON.stringify({
						forumId: 1,
						subject: "Alice thread",
						content: `<p><img src="${imgUrl}"></p>`,
					}),
				}),
				env,
			);
			expect(aliceThread.status).toBe(201);
			const threadId = ((await aliceThread.json()) as { data: { id: number } }).data.id;
			const committed = sqlite
				.prepare(
					"SELECT status, target_type, target_id, committed_at FROM upload_objects WHERE object_key = ?",
				)
				.get(imgKey) as {
				status: string;
				target_type: string;
				target_id: number;
				committed_at: number | null;
			};
			expect(committed.status).toBe("committed");
			expect(committed.target_type).toBe("thread");
			expect(committed.target_id).toBe(threadId);
			expect(committed.committed_at).not.toBeNull();

			// Upload a second image for reply & test Bob hijack on post.create + Alice commit
			const upload2 = await handleUpload(
				makeUploadRequest(makeJpegFile(1024), "post-image"),
				env,
				ctx,
				10,
			);
			const { url: img2Url, path: img2Key } = (
				(await upload2.json()) as { data: { url: string; path: string } }
			).data;

			const hijackReply = await createPost(
				new Request("https://example.com/api/v1/posts", {
					method: "POST",
					headers: { "Content-Type": "application/json", Authorization: `Bearer ${bobJwt}` },
					body: JSON.stringify({ threadId, content: `<p><img src="${img2Url}"></p>` }),
				}),
				env,
			);
			expect(hijackReply.status).toBe(403);

			const aliceReply = await createPost(
				new Request("https://example.com/api/v1/posts", {
					method: "POST",
					headers: { "Content-Type": "application/json", Authorization: `Bearer ${aliceJwt}` },
					body: JSON.stringify({ threadId, content: `<p><img src="${img2Url}"></p>` }),
				}),
				env,
			);
			expect(aliceReply.status).toBe(201);
			const replyId = ((await aliceReply.json()) as { data: { id: number } }).data.id;
			const committed2 = sqlite
				.prepare("SELECT status, target_type, target_id FROM upload_objects WHERE object_key = ?")
				.get(img2Key) as { status: string; target_type: string; target_id: number };
			expect(committed2).toEqual({ status: "committed", target_type: "post", target_id: replyId });

			// Upload a third image, expire it -> editMyPost rejects with 400 UPLOAD_EXPIRED
			const upload3 = await handleUpload(
				makeUploadRequest(makeJpegFile(1024), "post-image"),
				env,
				ctx,
				10,
			);
			const { url: img3Url, path: img3Key } = (
				(await upload3.json()) as { data: { url: string; path: string } }
			).data;
			sqlite.prepare("UPDATE upload_objects SET expires_at = 1 WHERE object_key = ?").run(img3Key);

			const expiredEdit = await editMyPost(
				new Request(`https://example.com/api/v1/me/posts/${replyId}`, {
					method: "PATCH",
					headers: { "Content-Type": "application/json", Authorization: `Bearer ${aliceJwt}` },
					body: JSON.stringify({ content: `<p><img src="${img3Url}"></p>` }),
				}),
				env,
			);
			expect(expiredEdit.status).toBe(400);
			expect(((await expiredEdit.json()) as { error: { code: string } }).error.code).toBe(
				"UPLOAD_EXPIRED",
			);

			// Valid fourth image committed via editMyPost
			const upload4 = await handleUpload(
				makeUploadRequest(makeJpegFile(1024), "post-image"),
				env,
				ctx,
				10,
			);
			const { url: img4Url, path: img4Key } = (
				(await upload4.json()) as { data: { url: string; path: string } }
			).data;
			const okEdit = await editMyPost(
				new Request(`https://example.com/api/v1/me/posts/${replyId}`, {
					method: "PATCH",
					headers: { "Content-Type": "application/json", Authorization: `Bearer ${aliceJwt}` },
					body: JSON.stringify({ content: `<p><img src="${img4Url}"></p>` }),
				}),
				env,
			);
			expect(okEdit.status).toBe(200);
			const committed4 = sqlite
				.prepare("SELECT status, target_id FROM upload_objects WHERE object_key = ?")
				.get(img4Key) as { status: string; target_id: number };
			expect(committed4).toEqual({ status: "committed", target_id: replyId });
		} finally {
			sqlite.close();
		}
	});

	it("reclaims previous managed avatar on replacement and refuses deleting unmanaged, shared, or foreign objects", async () => {
		const { sqlite, env, r2, objects } = createSqliteUploadFixture();
		try {
			const ctx = createMockCtx();
			const firstRes = await handleUpload(
				makeUploadRequest(makeJpegFile(1024), "avatar"),
				env,
				ctx,
				10,
			);
			expect(firstRes.status).toBe(200);
			const firstKey = ((await firstRes.json()) as { data: { path: string } }).data.path;
			expect(objects.has(firstKey)).toBe(true);

			const secondRes = await handleUpload(
				makeUploadRequest(makeJpegFile(1024), "avatar"),
				env,
				ctx,
				10,
			);
			expect(secondRes.status).toBe(200);
			const secondKey = ((await secondRes.json()) as { data: { path: string } }).data.path;
			expect(secondKey).not.toBe(firstKey);
			expect(objects.has(firstKey)).toBe(false);
			expect(objects.has(secondKey)).toBe(true);
			expect(
				sqlite.prepare("SELECT * FROM upload_objects WHERE object_key = ?").get(firstKey),
			).toBeUndefined();

			// Shared avatar must NOT be deleted when one user replaces it
			sqlite.prepare("UPDATE users SET avatar_path = ? WHERE id = 20").run(secondKey);
			const thirdRes = await handleUpload(
				makeUploadRequest(makeJpegFile(1024), "avatar"),
				env,
				ctx,
				10,
			);
			expect(thirdRes.status).toBe(200);
			expect(objects.has(secondKey)).toBe(true);

			// Unmanaged key must NOT be deleted
			objects.set("legacy/external.jpg", new ArrayBuffer(16));
			expect(await reclaimReplacedAvatar(env, 10, "legacy/external.jpg", secondKey)).toBe(false);
			expect(objects.has("legacy/external.jpg")).toBe(true);

			// Foreign-owned key must NOT be deleted
			const foreignKey = "avatars/550e8400-e29b-41d4-a716-446655440099.jpg";
			objects.set(foreignKey, new ArrayBuffer(16));
			sqlite
				.prepare(
					"INSERT INTO upload_objects (object_key, owner_user_id, purpose, size_bytes, content_type, status, created_at, expires_at) VALUES (?, 20, 'avatar', 16, 'image/jpeg', 'committed', 1, 9999999999)",
				)
				.run(foreignKey);
			expect(await reclaimReplacedAvatar(env, 10, foreignKey, secondKey)).toBe(false);
			expect(objects.has(foreignKey)).toBe(true);

			// R2 delete error downgrades tracked avatar to expired pending for retry
			const retryKey = "avatars/550e8400-e29b-41d4-a716-446655440088.jpg";
			sqlite
				.prepare(
					"INSERT INTO upload_objects (object_key, owner_user_id, purpose, size_bytes, content_type, status, created_at, expires_at) VALUES (?, 10, 'avatar', 16, 'image/jpeg', 'committed', 1, 9999999999)",
				)
				.run(retryKey);
			const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
			vi.mocked(r2.delete).mockRejectedValueOnce(new Error("transient R2 error"));
			try {
				expect(await reclaimReplacedAvatar(env, 10, retryKey, secondKey, 5000)).toBe(false);
				const downgraded = sqlite
					.prepare("SELECT status, expires_at FROM upload_objects WHERE object_key = ?")
					.get(retryKey) as { status: string; expires_at: number };
				expect(downgraded).toEqual({ status: "pending", expires_at: 5000 });
			} finally {
				warn.mockRestore();
			}
		} finally {
			sqlite.close();
		}
	});

	it("cleanupOrphanUploads deletes expired pending objects from R2 and D1 while preserving active/committed/referenced ones", async () => {
		const { sqlite, env, r2, objects } = createSqliteUploadFixture();
		try {
			const now = Math.floor(Date.now() / 1000);
			const ctx = createMockCtx();

			const orphanRes = await handleUpload(
				makeUploadRequest(makeJpegFile(1024), "post-image"),
				env,
				ctx,
				10,
			);
			const orphanKey = ((await orphanRes.json()) as { data: { path: string } }).data.path;

			const freshRes = await handleUpload(
				makeUploadRequest(makeJpegFile(1024), "post-image"),
				env,
				ctx,
				10,
			);
			const freshKey = ((await freshRes.json()) as { data: { path: string } }).data.path;

			const avatarRes = await handleUpload(
				makeUploadRequest(makeJpegFile(1024), "avatar"),
				env,
				ctx,
				10,
			);
			const committedAvatarKey = ((await avatarRes.json()) as { data: { path: string } }).data.path;

			// Expire only orphanKey
			sqlite
				.prepare("UPDATE upload_objects SET expires_at = ? WHERE object_key = ?")
				.run(now - 10, orphanKey);

			// Seed an expired pending avatar that is actually still referenced by user 20 (defense-in-depth)
			const referencedAvatar = "avatars/550e8400-e29b-41d4-a716-446655440077.jpg";
			objects.set(referencedAvatar, new ArrayBuffer(16));
			sqlite.prepare("UPDATE users SET avatar_path = ? WHERE id = 20").run(referencedAvatar);
			sqlite
				.prepare(
					"INSERT INTO upload_objects (object_key, owner_user_id, purpose, size_bytes, content_type, status, created_at, expires_at) VALUES (?, 20, 'avatar', 16, 'image/jpeg', 'pending', ?, ?)",
				)
				.run(referencedAvatar, now - PENDING_UPLOAD_TTL_SECONDS - 10, now - 10);

			// Seed an unmanaged expired row that must not trigger R2.delete
			objects.set("etc/passwd", new ArrayBuffer(8));
			sqlite
				.prepare(
					"INSERT INTO upload_objects (object_key, owner_user_id, purpose, size_bytes, content_type, status, created_at, expires_at) VALUES ('etc/passwd', 10, 'post-image', 8, 'image/jpeg', 'pending', 1, ?)",
				)
				.run(now - 10);

			const summary = await cleanupOrphanUploads(env, now);
			expect(summary).toEqual({ deletedCount: 1, failedCount: 0 });
			expect(objects.has(orphanKey)).toBe(false);
			expect(objects.has(freshKey)).toBe(true);
			expect(objects.has(committedAvatarKey)).toBe(true);
			expect(objects.has(referencedAvatar)).toBe(true);
			expect(objects.has("etc/passwd")).toBe(true);

			// Referenced avatar row was repaired to committed
			const repaired = sqlite
				.prepare("SELECT status FROM upload_objects WHERE object_key = ?")
				.get(referencedAvatar) as { status: string };
			expect(repaired.status).toBe("committed");

			// Failed R2 delete leaves metadata row in D1 for next cron retry
			sqlite
				.prepare("UPDATE upload_objects SET expires_at = ? WHERE object_key = ?")
				.run(now - 5, freshKey);
			const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
			vi.mocked(r2.delete).mockRejectedValueOnce(new Error("R2 down"));
			try {
				const retrySummary = await cleanupOrphanUploads(env, now);
				expect(retrySummary).toEqual({ deletedCount: 0, failedCount: 1 });
				expect(
					sqlite.prepare("SELECT status FROM upload_objects WHERE object_key = ?").get(freshKey),
				).toBeDefined();
			} finally {
				warn.mockRestore();
			}
		} finally {
			sqlite.close();
		}
	});
});
