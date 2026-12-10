// @ellie/shared — Shared utilities and types

export type { ApiErrorData } from "./api-error";
export { ApiError } from "./api-error";
export {
	FALLBACK_AVATAR_URL,
	getAttachmentThumbUrl,
	getAttachmentUrl,
	getSmileyUrl,
	getStampImageUrl,
	getStaticImageUrl,
	getUserAvatarUrl,
} from "./cdn";
export {
	type ExtractClientIpOptions,
	extractClientIp,
	type ReadOnlyHeaders,
} from "./client-ip";
export { isMutatingMethod, validateOriginForAllowed } from "./csrf";

export {
	isCanonicalInternalHref,
	type LegacyDiscuzTarget,
	MAX_LEGACY_URL_LENGTH,
	parseLegacyPidHash,
	parseStrictPageGte2,
	parseStrictPositiveId,
	type ResolveLegacyDiscuzOptions,
	resolveLegacyDiscuzPath,
	rewriteLegacyInternalHref,
} from "./legacy-url";

export {
	ADMIN_LOGO,
	FORUM_ART_BASE,
	FORUM_LOGOS,
	resolveSiteAsset,
	SITE_ART,
	SITE_ASSET_BASE,
	siteArtworkBackground,
} from "./site-assets";

export type { BreadcrumbItem } from "./viewmodels/breadcrumbs";
export {
	formatCompactNumber,
	formatDate,
	formatDateTime,
	formatExactDateTime,
	formatLocaleDate,
	formatNumber,
	formatRelativeTime,
} from "./viewmodels/formatting";
export {
	emptyPage,
	generatePageNumbers,
	type PageItem,
	type PaginatedResult,
} from "./viewmodels/pagination";
export { parseIntParam, parsePageParam } from "./viewmodels/params";
