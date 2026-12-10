import { FORUM_LOGOS, resolveSiteAsset, SITE_ASSET_BASE } from "@ellie/shared";

interface ForumLogoProps {
	height: number;
	className?: string;
	sizes?: string;
	variant?: "auto" | "light" | "dark";
	lightSrc?: string;
	darkSrc?: string;
	alt?: string;
}

export function ForumLogo({
	height,
	className = "",
	sizes = `${height * 3}px`,
	variant = "auto",
	lightSrc = FORUM_LOGOS.light,
	darkSrc = FORUM_LOGOS.dark,
	alt = "Ellie",
}: ForumLogoProps) {
	return (variant === "auto" ? ["light", "dark"] : [variant]).map((theme) => {
		const src = resolveSiteAsset(theme === "light" ? lightSrc : darkSrc);
		if (!src) return null;
		const optimized = src === FORUM_LOGOS.light || src === FORUM_LOGOS.dark;
		const sourceTheme = src === FORUM_LOGOS.light ? "light" : "dark";
		return (
			<img
				key={theme}
				src={src}
				srcSet={
					optimized
						? [120, 240, 360, 600]
								.map(
									(width) => `${SITE_ASSET_BASE}/forum-logo-${sourceTheme}-${width}.webp ${width}w`,
								)
								.join(", ")
						: undefined
				}
				sizes={optimized ? sizes : undefined}
				width={optimized ? 600 : undefined}
				height={optimized ? 200 : height}
				alt={alt}
				decoding="async"
				style={{ height }}
				className={`w-auto ${variant === "auto" ? (theme === "light" ? "dark:hidden" : "hidden dark:block") : ""} ${className}`}
			/>
		);
	});
}
