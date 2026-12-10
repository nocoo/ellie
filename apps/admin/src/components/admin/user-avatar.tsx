"use client";

import { FALLBACK_AVATAR_URL, getUserAvatarUrl } from "@ellie/shared";
import { Avatar, AvatarFallback, AvatarImage } from "@nocoo/basalt";
import { useState } from "react";

interface UserAvatarProps {
	username: string;
	avatarPath: string;
	size?: number;
	className?: string;
}

export function UserAvatar({ username, avatarPath, size, className }: UserAvatarProps) {
	const src = getUserAvatarUrl(avatarPath);
	const [failedSrc, setFailedSrc] = useState<string | null>(null);
	const imageSrc = failedSrc === src ? FALLBACK_AVATAR_URL : src;
	const sizeStyle = typeof size === "number" ? { width: size, height: size } : undefined;
	return (
		<Avatar role="img" aria-label={username} className={className} style={sizeStyle}>
			<AvatarImage
				src={imageSrc}
				alt=""
				loading="lazy"
				onLoadingStatusChange={(status) => {
					if (status === "error" && imageSrc !== FALLBACK_AVATAR_URL) setFailedSrc(src);
				}}
			/>
			<AvatarFallback>
				<img src={FALLBACK_AVATAR_URL} alt="" className="h-full w-full object-cover" />
			</AvatarFallback>
		</Avatar>
	);
}
