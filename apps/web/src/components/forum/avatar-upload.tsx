"use client";

// Avatar upload component with drag-and-drop support
// Validates client-side then uploads to /api/v1/upload with purpose=avatar

import { Loader2, Upload } from "@nocoo/basalt/icons";
import { type DragEvent, useCallback, useRef, useState } from "react";
import { useForumToast } from "@/components/forum/forum-toast";
import { UserAvatar } from "@/components/forum/user-avatar";
import { AVATAR_ALLOWED_TYPES, AVATAR_MAX_UPLOAD_MB } from "@/lib/avatar";
import { uploadAvatar } from "@/lib/forum-browser-api";
import { cn } from "@/lib/utils";
import { invalidateWriteGateCache } from "@/viewmodels/forum/write-gate";

interface AvatarUploadProps {
	currentUrl: string;
	onUploadComplete: (newUrl: string) => void;
	disabled?: boolean;
	onBusyChange?: (busy: boolean) => void;
}

export function AvatarUpload({
	currentUrl,
	onUploadComplete,
	disabled,
	onBusyChange,
}: AvatarUploadProps) {
	const toast = useForumToast();
	const [isDragging, setIsDragging] = useState(false);
	const [isUploading, setIsUploading] = useState(false);
	const uploadingRef = useRef(false);
	const [error, setError] = useState<string | null>(null);
	const [previewUrl, setPreviewUrl] = useState(currentUrl);

	const validateFile = useCallback((file: File): string | null => {
		if (!AVATAR_ALLOWED_TYPES.includes(file.type)) {
			return "仅支持 JPG 和 PNG 格式";
		}
		if (file.size > AVATAR_MAX_UPLOAD_MB * 1024 * 1024) {
			return `文件大小不能超过 ${AVATAR_MAX_UPLOAD_MB} MB`;
		}
		return null;
	}, []);

	const uploadFile = useCallback(
		async (file: File) => {
			if (disabled || uploadingRef.current) return;
			// Client-side validation
			const validationError = validateFile(file);
			if (validationError) {
				setError(validationError);
				toast.error({ title: "头像上传失败", description: validationError });
				return;
			}

			uploadingRef.current = true;
			setIsUploading(true);
			onBusyChange?.(true);
			setError(null);

			try {
				const parsed = await uploadAvatar(file);
				if (parsed.kind === "success") {
					const newUrl = parsed.url;
					setPreviewUrl(newUrl);
					onUploadComplete(newUrl);
					invalidateWriteGateCache();
					toast.success("头像已上传");
				} else if (parsed.kind === "email-not-verified") {
					// `apiClient.upload` already dispatched the global §5.4 event
					// (single source of truth). Component only renders inline
					// error + toast; do NOT re-dispatch here.
					setError("请先验证邮箱后再上传头像");
					toast.error({ title: "头像上传失败", description: "请先验证邮箱后再上传头像" });
				} else {
					setError(parsed.message);
					toast.error({ title: "头像上传失败", description: parsed.message });
				}
			} catch {
				setError("上传失败，请重试");
				toast.error({ title: "头像上传失败", description: "上传失败，请重试" });
			} finally {
				uploadingRef.current = false;
				setIsUploading(false);
				onBusyChange?.(false);
			}
		},
		[onUploadComplete, validateFile, toast, disabled, onBusyChange],
	);

	const handleDrop = (e: DragEvent<HTMLDivElement>) => {
		e.preventDefault();
		setIsDragging(false);

		if (disabled || isUploading) return;

		const file = e.dataTransfer.files[0];
		if (file) uploadFile(file);
	};

	const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
		e.preventDefault();
		if (!disabled && !isUploading) {
			setIsDragging(true);
		}
	};

	const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
		e.preventDefault();
		setIsDragging(false);
	};

	const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		if (file) uploadFile(file);
		// Reset input so same file can be selected again
		e.target.value = "";
	};

	const isDisabled = disabled || isUploading;

	return (
		<div className="space-y-3">
			<section
				onDrop={handleDrop}
				onDragOver={handleDragOver}
				onDragLeave={handleDragLeave}
				aria-label="头像上传拖放区"
				className={cn(
					"relative rounded-lg border-2 border-dashed p-4 transition-colors",
					isDragging
						? "border-basalt-primary bg-basalt-primary/5"
						: "border-basalt-muted-foreground/25",
					isDisabled && "pointer-events-none opacity-50",
				)}
			>
				<div className="flex flex-col items-center gap-3">
					{/* Preview */}
					<div className="relative">
						<UserAvatar
							src={previewUrl}
							alt="头像预览"
							className="h-20 w-20 rounded-full object-cover border-2 border-basalt-background shadow-sm"
						/>
						{isUploading && (
							<div className="absolute inset-0 flex items-center justify-center rounded-full bg-basalt-background/70">
								<Loader2 className="h-6 w-6 animate-spin text-basalt-primary" />
							</div>
						)}
					</div>

					{/* Instructions */}
					<div className="text-center">
						<div className="flex items-center justify-center gap-1.5 text-sm text-basalt-muted-foreground">
							<Upload className="h-4 w-4" />
							<span>拖拽图片到此处，或点击上传</span>
						</div>
						<p className="text-xs text-basalt-muted-foreground/70 mt-1">
							JPG / PNG，最大 {AVATAR_MAX_UPLOAD_MB} MB，上传后自动压缩并立即生效
						</p>
					</div>
				</div>

				{/* Invisible file input */}
				<input
					type="file"
					accept={AVATAR_ALLOWED_TYPES.join(",")}
					className="absolute inset-0 cursor-pointer opacity-0"
					onChange={handleFileChange}
					disabled={isDisabled}
					aria-label="上传头像"
				/>
			</section>

			{/* Error message */}
			{error && <p className="text-sm text-basalt-destructive text-center">{error}</p>}
		</div>
	);
}
