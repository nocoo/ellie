import { errorResponse } from "../middleware/error";
import type { Env } from "./env";
import { jsonResponse } from "./response";
import { deletePendingUploadRecord, reservePendingUpload } from "./upload-objects";

const MIME_TO_EXT: Record<string, string> = {
	"image/jpeg": "jpg",
	"image/png": "png",
	"image/webp": "webp",
	"image/gif": "gif",
};

const EXT_TO_MIME: Record<string, string> = {
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	png: "image/png",
	webp: "image/webp",
	gif: "image/gif",
};

export const POST_IMAGE_PREFIX = "post-images/";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Build a post-image R2 key for a freshly uploaded file.
 *
 * The path uses a freshly generated UUID so that callers can never collide
 * on filename and so the public URL doesn't leak user IDs.
 */
export function generatePostImagePath(mimeType: string): string {
	const ext = MIME_TO_EXT[mimeType] ?? "jpg";
	return `${POST_IMAGE_PREFIX}${crypto.randomUUID()}.${ext}`;
}

export function validatePostImageKey(pathSuffix: string): { key: string; mime: string } | null {
	if (
		pathSuffix.length === 0 ||
		pathSuffix.includes("..") ||
		pathSuffix.includes("//") ||
		pathSuffix.includes("\\") ||
		pathSuffix.startsWith("/") ||
		pathSuffix.endsWith("/")
	) {
		return null;
	}

	if (pathSuffix.includes("/")) return null;

	const dot = pathSuffix.lastIndexOf(".");
	if (dot <= 0 || dot === pathSuffix.length - 1) return null;

	const basename = pathSuffix.slice(0, dot);
	const ext = pathSuffix.slice(dot + 1).toLowerCase();

	if (!UUID_RE.test(basename)) return null;
	const mime = EXT_TO_MIME[ext];
	if (!mime) return null;

	return { key: `${POST_IMAGE_PREFIX}${basename}.${ext}`, mime };
}

export async function handlePostImageUpload(
	env: Env,
	userId: number,
	imageData: ArrayBuffer,
	mimeType: string,
	origin?: string,
): Promise<Response> {
	const key = generatePostImagePath(mimeType);
	const reserved = await reservePendingUpload(env, {
		objectKey: key,
		ownerUserId: userId,
		purpose: "post-image",
		sizeBytes: imageData.byteLength,
		contentType: mimeType,
	});
	if (!reserved) {
		return errorResponse("UPLOAD_QUOTA_EXCEEDED", 429, undefined, origin);
	}

	try {
		await env.R2.put(key, imageData, {
			httpMetadata: { contentType: mimeType },
		});
	} catch (err) {
		await deletePendingUploadRecord(env, key).catch(() => {});
		return errorResponse(
			"UPLOAD_FAILED",
			500,
			{ message: err instanceof Error ? err.message : "R2 upload failed" },
			origin,
		);
	}

	const path = key.slice(POST_IMAGE_PREFIX.length);
	return jsonResponse(
		{
			url: `/api/post-image/${path}`,
			path: key,
			size: imageData.byteLength,
			contentType: mimeType,
		},
		origin,
	);
}

/**
 * Public-asset GET for post images. Streams the R2 object back with
 * immutable cache headers and `nosniff` so a malicious upload cannot be
 * reinterpreted as HTML/JS by the browser. Path validation is done by
 * `validatePostImageKey` so traversal/wrong prefix/wrong ext are 404'd
 * before we ever touch R2.
 */
export async function handleGetPostImage(
	pathSuffix: string,
	env: Env,
	origin?: string,
): Promise<Response> {
	const validated = validatePostImageKey(pathSuffix);
	if (!validated) {
		return errorResponse("NOT_FOUND", 404, undefined, origin);
	}

	const obj = await env.R2.get(validated.key);
	if (!obj) {
		return errorResponse("NOT_FOUND", 404, undefined, origin);
	}

	// Always derive Content-Type from the validated extension whitelist —
	// never trust R2-stored metadata. If something else (a misconfigured
	// admin write, a future bug) ever puts an object at this key shape
	// with `text/html` metadata, `nosniff` cannot rescue an explicit HTML
	// content-type. The extension is already constrained to a tiny
	// image-only whitelist by `validatePostImageKey`, so this is the only
	// safe source of truth here.
	const contentType = validated.mime;

	return new Response(obj.body, {
		status: 200,
		headers: {
			"Content-Type": contentType,
			"X-Content-Type-Options": "nosniff",
			"Cache-Control": "public, max-age=31536000, immutable",
		},
	});
}
