export interface UploadConfig {
	maxSize: number;
	allowedMimeTypes: string[];
	formatsLabel: string;
}

export const UPLOAD_CONFIGS: Record<string, UploadConfig> = {
	avatar: {
		maxSize: 200 * 1024,
		allowedMimeTypes: ["image/jpeg", "image/png"],
		formatsLabel: "JPG, PNG",
	},
	"post-image": {
		maxSize: 5 * 1024 * 1024,
		allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
		formatsLabel: "JPG, PNG, WebP, GIF",
	},
};
