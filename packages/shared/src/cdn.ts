const CDN_BASE = "https://t.no.mt";

export const FALLBACK_AVATAR_URL = "/default-avatar.gif";

export function getStaticImageUrl(filename: string): string {
	return `${CDN_BASE}/static/image/common/${filename}`;
}

export function getStampImageUrl(filename: string): string {
	return `${CDN_BASE}/static/image/stamp/${filename}`;
}

export function getSmileyUrl(directory: string, filename: string): string {
	return `${CDN_BASE}/static/image/smiley/${directory}/${filename}`;
}

export function getAttachmentUrl(filePath: string): string {
	if (!filePath?.trim()) {
		return `${CDN_BASE}/`;
	}

	const lowerPath = filePath.toLowerCase().trim();
	if (
		lowerPath.startsWith("javascript:") ||
		lowerPath.startsWith("data:") ||
		lowerPath.startsWith("vbscript:") ||
		lowerPath.startsWith("file:")
	) {
		return `${CDN_BASE}/`;
	}

	if (filePath.startsWith("http://") || filePath.startsWith("https://")) {
		try {
			const url = new URL(filePath);
			const cdnUrl = new URL(CDN_BASE);
			if (url.host === cdnUrl.host) {
				return filePath;
			}
		} catch {
			// Invalid URL falls back to CDN root.
		}
		return `${CDN_BASE}/`;
	}

	const sanitizedPath = filePath.replace(/\.\.\//g, "").replace(/^\/+/, "/");
	const path = sanitizedPath.startsWith("/") ? sanitizedPath : `/${sanitizedPath}`;
	return `${CDN_BASE}${path}`;
}

export function getAttachmentThumbUrl(filePath: string): string {
	return `${getAttachmentUrl(filePath)}.thumb.jpg`;
}

export function getUserAvatarUrl(avatarPath: string): string {
	if (typeof avatarPath !== "string") throw new TypeError("Avatar path is required");
	return avatarPath === "" ? FALLBACK_AVATAR_URL : `${CDN_BASE}/${avatarPath}`;
}
