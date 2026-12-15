import { confirmedRun } from "./d1-write";
import type { Env } from "./env";

export type UploadPurpose = "avatar" | "post-image";

export const PENDING_UPLOAD_TTL_SECONDS = 24 * 60 * 60;

export const UPLOAD_QUOTA = {
	maxPendingCount: 20,
	maxPendingBytes: 30 * 1024 * 1024,
	maxTotalCount: 500,
	maxTotalBytes: 200 * 1024 * 1024,
} as const;

const MANAGED_AVATAR_KEY_RE =
	/^avatars\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png)$/;
const MANAGED_POST_IMAGE_KEY_RE =
	/^post-images\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|jpeg|png|webp|gif)$/;
const POST_IMAGE_URL_RE =
	/\/api\/post-image\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpe?g|png|webp|gif))/gi;

export function isManagedAvatarKey(key: string): boolean {
	return MANAGED_AVATAR_KEY_RE.test(key);
}

export function isManagedPostImageKey(key: string): boolean {
	return MANAGED_POST_IMAGE_KEY_RE.test(key);
}

export function extractPostImageKeys(content: string): string[] {
	const found = new Set<string>();
	for (const match of content.matchAll(POST_IMAGE_URL_RE)) {
		const normalized = `post-images/${match[1].toLowerCase()}`;
		if (isManagedPostImageKey(normalized)) {
			found.add(normalized);
		}
	}
	return [...found];
}

export interface ReserveUploadInput {
	objectKey: string;
	ownerUserId: number;
	purpose: UploadPurpose;
	sizeBytes: number;
	contentType: string;
	now?: number;
}

export async function reservePendingUpload(env: Env, input: ReserveUploadInput): Promise<boolean> {
	const now = input.now ?? Math.floor(Date.now() / 1000);
	const expiresAt = now + PENDING_UPLOAD_TTL_SECONDS;

	const result = await confirmedRun(
		env.DB.prepare(
			`INSERT INTO upload_objects (
			   object_key, owner_user_id, purpose, size_bytes, content_type, status, created_at, expires_at
			 )
			 SELECT ?, ?, ?, ?, ?, 'pending', ?, ?
			 WHERE
			   (SELECT COUNT(*) FROM upload_objects WHERE owner_user_id = ? AND status = 'pending' AND expires_at > ?) < ?
			   AND (SELECT COALESCE(SUM(size_bytes), 0) FROM upload_objects WHERE owner_user_id = ? AND status = 'pending' AND expires_at > ?) + ? <= ?
			   AND (SELECT COUNT(*) FROM upload_objects WHERE owner_user_id = ? AND (status = 'committed' OR expires_at > ?)) < ?
			   AND (SELECT COALESCE(SUM(size_bytes), 0) FROM upload_objects WHERE owner_user_id = ? AND (status = 'committed' OR expires_at > ?)) + ? <= ?`,
		).bind(
			input.objectKey,
			input.ownerUserId,
			input.purpose,
			input.sizeBytes,
			input.contentType,
			now,
			expiresAt,
			input.ownerUserId,
			now,
			UPLOAD_QUOTA.maxPendingCount,
			input.ownerUserId,
			now,
			input.sizeBytes,
			UPLOAD_QUOTA.maxPendingBytes,
			input.ownerUserId,
			now,
			UPLOAD_QUOTA.maxTotalCount,
			input.ownerUserId,
			now,
			input.sizeBytes,
			UPLOAD_QUOTA.maxTotalBytes,
		),
	);

	return (result.meta.changes ?? 0) === 1;
}

export async function deletePendingUploadRecord(env: Env, objectKey: string): Promise<void> {
	await env.DB.prepare("DELETE FROM upload_objects WHERE object_key = ? AND status = 'pending'")
		.bind(objectKey)
		.run();
}

export async function commitAvatarUpload(
	env: Env,
	objectKey: string,
	userId: number,
	now = Math.floor(Date.now() / 1000),
): Promise<void> {
	await confirmedRun(
		env.DB.prepare(
			`UPDATE upload_objects
			 SET status = 'committed', target_type = 'user', target_id = ?, committed_at = ?
			 WHERE object_key = ? AND owner_user_id = ? AND purpose = 'avatar' AND status = 'pending'`,
		).bind(userId, now, objectKey, userId),
	);
}

export async function reclaimReplacedAvatar(
	env: Env,
	userId: number,
	oldAvatarPath: string,
	newAvatarPath: string,
	now = Math.floor(Date.now() / 1000),
): Promise<boolean> {
	if (!oldAvatarPath || oldAvatarPath === newAvatarPath || !isManagedAvatarKey(oldAvatarPath)) {
		return false;
	}

	const [sharedRef, tracked] = await Promise.all([
		env.DB.prepare("SELECT id FROM users WHERE avatar_path = ? AND id != ? LIMIT 1")
			.bind(oldAvatarPath, userId)
			.first<{ id: number }>(),
		env.DB.prepare("SELECT owner_user_id FROM upload_objects WHERE object_key = ?")
			.bind(oldAvatarPath)
			.first<{ owner_user_id: number }>(),
	]);

	if (sharedRef) return false;
	if (tracked && tracked.owner_user_id !== userId) return false;

	try {
		await env.R2.delete(oldAvatarPath);
	} catch (err) {
		console.warn("[upload] failed to delete replaced avatar from R2", {
			userId,
			oldAvatarPath,
			err,
		});
		if (tracked) {
			// Downgrade to expired pending so scheduled orphan cleanup retries deletion.
			await env.DB.prepare(
				"UPDATE upload_objects SET status = 'pending', expires_at = ? WHERE object_key = ? AND owner_user_id = ?",
			)
				.bind(now, oldAvatarPath, userId)
				.run()
				.catch(() => {});
		}
		return false;
	}

	if (tracked) {
		await env.DB.prepare("DELETE FROM upload_objects WHERE object_key = ? AND owner_user_id = ?")
			.bind(oldAvatarPath, userId)
			.run();
	}
	return true;
}

export type ValidatePostImagesResult =
	| { ok: true; pendingKeys: string[] }
	| { ok: false; code: "UPLOAD_FORBIDDEN" | "UPLOAD_EXPIRED"; status: 403 | 400 };

export async function validatePostImagesForUser(
	env: Env,
	content: string,
	userId: number,
	now = Math.floor(Date.now() / 1000),
): Promise<ValidatePostImagesResult> {
	const keys = extractPostImageKeys(content);
	if (keys.length === 0) return { ok: true, pendingKeys: [] };

	const rows = await env.DB.prepare(
		`SELECT object_key, owner_user_id, purpose, status, expires_at
		 FROM upload_objects
		 WHERE object_key IN (SELECT value FROM json_each(?))`,
	)
		.bind(JSON.stringify(keys))
		.all<{
			object_key: string;
			owner_user_id: number;
			purpose: string;
			status: string;
			expires_at: number;
		}>();

	if (!rows.success) throw new Error("Upload ownership lookup failed");

	const pendingKeys: string[] = [];
	for (const row of rows.results) {
		if (row.purpose !== "post-image") {
			return { ok: false, code: "UPLOAD_FORBIDDEN", status: 403 };
		}
		if (row.status === "pending") {
			if (row.owner_user_id !== userId) {
				return { ok: false, code: "UPLOAD_FORBIDDEN", status: 403 };
			}
			if (row.expires_at <= now) {
				return { ok: false, code: "UPLOAD_EXPIRED", status: 400 };
			}
			pendingKeys.push(row.object_key);
		}
	}

	return { ok: true, pendingKeys };
}

export async function commitPendingPostImages(
	env: Env,
	pendingKeys: string[],
	userId: number,
	targetType: "post" | "thread",
	targetId: number,
	now = Math.floor(Date.now() / 1000),
): Promise<number> {
	if (pendingKeys.length === 0) return 0;

	const result = await confirmedRun(
		env.DB.prepare(
			`UPDATE upload_objects
			 SET status = 'committed', target_type = ?, target_id = ?, committed_at = ?
			 WHERE object_key IN (SELECT value FROM json_each(?))
			   AND owner_user_id = ?
			   AND purpose = 'post-image'
			   AND status = 'pending'
			   AND expires_at > ?`,
		).bind(targetType, targetId, now, JSON.stringify(pendingKeys), userId, now),
	);

	return Number(result.meta.changes ?? 0);
}

export async function cleanupOrphanUploads(
	env: Env,
	now = Math.floor(Date.now() / 1000),
	batchSize = 100,
): Promise<{ deletedCount: number; failedCount: number }> {
	const expired = await env.DB.prepare(
		`SELECT object_key, purpose
		 FROM upload_objects
		 WHERE status = 'pending' AND expires_at <= ?
		 ORDER BY expires_at ASC
		 LIMIT ?`,
	)
		.bind(now, batchSize)
		.all<{ object_key: string; purpose: string }>();

	if (!expired.success) throw new Error("Orphan upload lookup failed");

	let deletedCount = 0;
	let failedCount = 0;

	for (const row of expired.results) {
		const isManaged =
			row.purpose === "avatar"
				? isManagedAvatarKey(row.object_key)
				: row.purpose === "post-image" && isManagedPostImageKey(row.object_key);

		if (!isManaged) {
			await env.DB.prepare(
				"DELETE FROM upload_objects WHERE object_key = ? AND status = 'pending' AND expires_at <= ?",
			)
				.bind(row.object_key, now)
				.run();
			continue;
		}

		if (row.purpose === "avatar") {
			const activeRef = await env.DB.prepare("SELECT id FROM users WHERE avatar_path = ? LIMIT 1")
				.bind(row.object_key)
				.first<{ id: number }>();
			if (activeRef) {
				await env.DB.prepare(
					`UPDATE upload_objects
					 SET status = 'committed', target_type = 'user', target_id = ?, committed_at = ?
					 WHERE object_key = ? AND status = 'pending'`,
				)
					.bind(activeRef.id, now, row.object_key)
					.run();
				continue;
			}
		}

		try {
			await env.R2.delete(row.object_key);
			await confirmedRun(
				env.DB.prepare(
					"DELETE FROM upload_objects WHERE object_key = ? AND status = 'pending' AND expires_at <= ?",
				).bind(row.object_key, now),
			);
			deletedCount++;
		} catch (err) {
			failedCount++;
			console.warn("[cron] orphan upload delete failed", { key: row.object_key, err });
		}
	}

	return { deletedCount, failedCount };
}
