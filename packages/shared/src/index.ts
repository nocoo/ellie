// @ellie/shared — Shared utilities and types

export type { ApiErrorData } from "./api-error";
// API Error
export { ApiError } from "./api-error";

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

// Viewmodels
export type { BreadcrumbItem } from "./viewmodels/breadcrumbs";
export {
	formatCompactNumber,
	formatDate,
	formatDateTime,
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
