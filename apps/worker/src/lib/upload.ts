import { errorResponse } from "../middleware/error";
import { invalidateUserCaches } from "./cache/invalidate";
import type { Env } from "./env";
import { sniffImageType } from "./imageMagicBytes";
import { handlePostImageUpload } from "./postImage";
import { jsonResponse } from "./response";
import { UPLOAD_CONFIGS } from "./upload-config";

export function generateAvatarPath(mimeType: string): string {
	const uuid = crypto.randomUUID();
	const ext = mimeType === "image/png" ? "png" : "jpg";
	return `avatars/${uuid}.${ext}`;
}

export async function handleUpload(
	request: Request,
	env: Env,
	ctx: ExecutionContext,
	userId: number,
	origin?: string,
): Promise<Response> {
	let formData: FormData;
	try {
		formData = await request.formData();
	} catch {
		return errorResponse(
			"INVALID_REQUEST",
			400,
			{ message: "Invalid multipart form data" },
			origin,
		);
	}

	const file = formData.get("file") as File | null;
	const purpose = formData.get("purpose") as string | null;

	// Validate purpose — use Object.hasOwn to avoid prototype pollution
	if (!purpose || !Object.hasOwn(UPLOAD_CONFIGS, purpose)) {
		return errorResponse("INVALID_PURPOSE", 400, undefined, origin);
	}

	const config = UPLOAD_CONFIGS[purpose];

	if (!file) {
		return errorResponse("NO_FILE", 400, undefined, origin);
	}

	if (file.size > config.maxSize) {
		return errorResponse(
			"FILE_TOO_LARGE",
			413,
			{
				message: `File size exceeds ${config.maxSize / 1024} KB limit`,
				maxSize: config.maxSize,
				actualSize: file.size,
			},
			origin,
		);
	}

	if (!config.allowedMimeTypes.includes(file.type)) {
		return errorResponse(
			"INVALID_FORMAT",
			415,
			{
				message: `Only ${config.formatsLabel} formats are allowed`,
				allowedTypes: config.allowedMimeTypes,
				actualType: file.type,
			},
			origin,
		);
	}

	const arrayBuffer = await file.arrayBuffer();

	// Magic-byte sniff — never trust the client-supplied Content-Type alone.
	// Reject if the bytes don't match any whitelisted image format, or if the
	// sniffed format isn't allowed by the per-purpose config.
	const sniffed = sniffImageType(arrayBuffer);
	if (!sniffed || !config.allowedMimeTypes.includes(sniffed)) {
		return errorResponse(
			"INVALID_FORMAT",
			415,
			{
				message: `File contents do not match an accepted image format (${config.formatsLabel})`,
				allowedTypes: config.allowedMimeTypes,
				actualType: file.type,
				sniffedType: sniffed,
			},
			origin,
		);
	}

	if (purpose === "avatar") {
		return handleAvatarUpload(env, ctx, userId, arrayBuffer, sniffed, origin);
	}

	if (purpose === "post-image") {
		return handlePostImageUpload(env, arrayBuffer, sniffed, origin);
	}

	// Unknown purpose that nonetheless passed the Object.hasOwn check —
	// indicates a config entry without a handler. Fail closed.
	return errorResponse("INVALID_PURPOSE", 400, undefined, origin);
}

/**
 * Handle avatar-specific upload logic.
 * Generates a new GUID-based path for each upload to avoid cache issues.
 */
async function handleAvatarUpload(
	env: Env,
	ctx: ExecutionContext,
	userId: number,
	imageData: ArrayBuffer,
	mimeType: string,
	origin?: string,
): Promise<Response> {
	const key = generateAvatarPath(mimeType);

	try {
		await env.R2.put(key, imageData, {
			httpMetadata: {
				contentType: mimeType,
				cacheControl: "public, max-age=31536000, immutable",
			},
		});
	} catch (err) {
		return errorResponse(
			"UPLOAD_FAILED",
			500,
			{ message: err instanceof Error ? err.message : "R2 upload failed" },
			origin,
		);
	}

	const saved = await env.DB.prepare("UPDATE users SET avatar_path = ? WHERE id = ?")
		.bind(key, userId)
		.run();

	if (!saved.success || saved.meta.changes !== 1)
		throw new Error("Avatar mapping could not be saved");

	ctx.waitUntil(invalidateUserCaches(env, userId));

	return jsonResponse(
		{
			url: `https://t.no.mt/${key}`,
			path: key,
			size: imageData.byteLength,
		},
		origin,
	);
}
