"use client";

import { ImagePlus } from "@nocoo/basalt/icons";
import { useRouter } from "next/navigation";
import { AvatarUpload } from "@/components/forum/avatar-upload";
import { useAvatarContext, useAvatarUrl } from "@/contexts/avatar-context";

export interface MeAvatarSectionProps {
	userId: number;
	avatarPath: string;
}

export function MeAvatarSection({ userId, avatarPath }: MeAvatarSectionProps) {
	const router = useRouter();
	const { updateAvatar } = useAvatarContext();
	const avatarUrl = useAvatarUrl(userId, avatarPath);

	const handleAvatarUploadComplete = (newUrl: string) => {
		updateAvatar(userId, newUrl);
		router.refresh();
	};

	return (
		<div className="flex h-full flex-col rounded-basalt-lg border border-basalt-border bg-basalt-card p-4 sm:p-5">
			<div className="mb-3 flex items-center gap-2">
				<ImagePlus className="size-4 text-basalt-primary" aria-hidden="true" />
				<h2 id="avatar-section-heading" className="text-base font-semibold text-basalt-foreground">
					头像
				</h2>
			</div>
			<p className="mb-4 text-xs text-basalt-muted-foreground leading-relaxed">
				上传一张便于识别的头像，上传后会自动压缩。
			</p>
			<AvatarUpload currentUrl={avatarUrl} onUploadComplete={handleAvatarUploadComplete} />
		</div>
	);
}
