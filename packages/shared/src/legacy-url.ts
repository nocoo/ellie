/**
 * Single-source-of-truth legacy Discuz 6/7/X URL resolver.
 *
 * Pure, side-effect-free, strict parameter type & length validation:
 * - Positive IDs: 1..12 digits (`^[1-9]\d{0,11}$`, safe integer)
 * - Page numbers: 1..7 digits (`^[1-9]\d{0,6}$`)
 * - Raw URL / referer ceiling: 2048 chars (prevents ReDoS / memory abuse)
 * - Strict host allowlist (`bbs.tongji.net`, http/https, no userinfo/port)
 * - Destination always starts with single `/` (never `//`)
 */

export interface LegacyDiscuzTarget {
	/** Destination path + optional query. Always starts with single `/`. */
	destination: string;
	/** Omitted for permanent 301 redirects; 302 for dynamic post/lastpost resolution. */
	status?: 302;
}

export interface ResolveLegacyDiscuzOptions {
	/**
	 * When true (render-time href rewriting), also inspect `#pidNNN` / `#post-NNN`
	 * fragments so links jump straight to `/posts/:pid` for exact page resolution.
	 */
	allowFragmentPid?: boolean;
}

export const MAX_LEGACY_URL_LENGTH = 2048;

const ALLOWED_LEGACY_HOSTS = new Set(["bbs.tongji.net"]);
const STRICT_ID_RE = /^[1-9]\d{0,11}$/;
const STRICT_PAGE_RE = /^[1-9]\d{0,6}$/;
const PID_HASH_RE = /^#(?:pid|post-)([1-9]\d{0,11})$/i;

function hasUnsafeUrlChars(value: string): boolean {
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		if (code <= 0x1f || code === 0x7f || code === 0x5c) return true;
	}
	return false;
}

const FORUM_HTML_RE = /^\/forum-(\d{1,12})-(\d{1,7})\.html$/i;
const THREAD_HTML_RE = /^\/thread-(\d{1,12})-(\d{1,7})-(\d{1,12})\.html$/i;
const USER_HTML_RE = /^\/(?:space|profile)-uid-(\d{1,12})\.html$/i;

const RELATIVE_LEGACY_PREFIX_RE =
	/^\/?(?:viewthread\.php|forumdisplay\.php|redirect\.php|forum\.php|space\.php|home\.php|frame\.php|thread-\d|forum-\d|(?:space|profile)-uid-\d)/i;

const CANONICAL_INTERNAL_HREF_RE =
	/^\/(?:threads|forums|users|posts)\/[1-9]\d{0,11}(?:\/[1-9]\d{0,6})?(?:\?[A-Za-z0-9_=&%-]*)?(?:#[A-Za-z0-9_-]*)?$/;

export function parseStrictPositiveId(raw: string | null | undefined): number | null {
	if (raw == null || !STRICT_ID_RE.test(raw)) return null;
	const n = Number(raw);
	return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function parseStrictPageGte2(raw: string | null | undefined): number | null {
	if (raw == null || !STRICT_PAGE_RE.test(raw)) return null;
	const n = Number(raw);
	return Number.isSafeInteger(n) && n >= 2 ? n : null;
}

export function parseLegacyPidHash(hash: string | null | undefined): number | null {
	if (!hash || hash.length > 20) return null;
	const m = PID_HASH_RE.exec(hash);
	return m ? parseStrictPositiveId(m[1]) : null;
}

export function isCanonicalInternalHref(href: string | undefined): boolean {
	if (!href || href.length > MAX_LEGACY_URL_LENGTH) return false;
	return CANONICAL_INTERNAL_HREF_RE.test(href);
}

function buildForumDest(fid: number, page: number | null): string {
	return page != null && page >= 2 ? `/forums/${fid}/${page}` : `/forums/${fid}`;
}

function buildThreadDest(tid: number, page: number | null, returnFid: number | null): string {
	const path = page != null && page >= 2 ? `/threads/${tid}/${page}` : `/threads/${tid}`;
	if (returnFid == null) return path;
	const params = new URLSearchParams();
	params.set("returnTo", `/forums/${returnFid}`);
	return `${path}?${params.toString()}`;
}

function buildPostLocateDest(pid: number, fallbackTid: number | null): LegacyDiscuzTarget {
	const destination = fallbackTid != null ? `/posts/${pid}?tid=${fallbackTid}` : `/posts/${pid}`;
	return { destination, status: 302 };
}

function extractPid(url: URL, allowFragmentPid: boolean): number | null {
	const fromQuery = parseStrictPositiveId(url.searchParams.get("pid"));
	if (fromQuery != null) return fromQuery;
	return allowFragmentPid ? parseLegacyPidHash(url.hash) : null;
}

function resolveRedirectParams(url: URL): LegacyDiscuzTarget | null {
	const goto = (url.searchParams.get("goto") ?? "").toLowerCase();
	const pid = parseStrictPositiveId(url.searchParams.get("pid"));
	const tid =
		parseStrictPositiveId(url.searchParams.get("ptid")) ??
		parseStrictPositiveId(url.searchParams.get("tid"));

	if (goto === "findpost") {
		return pid != null ? buildPostLocateDest(pid, tid) : null;
	}
	if (goto === "lastpost" || goto === "newpost") {
		return tid != null ? { destination: `/threads/${tid}?last=1`, status: 302 } : null;
	}
	if (pid != null) {
		return buildPostLocateDest(pid, tid);
	}
	return null;
}

function isAllowedAbsoluteLegacyUrl(url: URL): boolean {
	if (url.protocol !== "http:" && url.protocol !== "https:") return false;
	if (url.username !== "" || url.password !== "" || url.port !== "") return false;
	return ALLOWED_LEGACY_HOSTS.has(url.hostname.toLowerCase());
}

function resolveStaticHtmlPath(url: URL, allowFragmentPid: boolean): LegacyDiscuzTarget | null {
	const pathname = url.pathname;
	const forumHtml = FORUM_HTML_RE.exec(pathname);
	if (forumHtml) {
		const fid = parseStrictPositiveId(forumHtml[1]);
		return fid != null
			? { destination: buildForumDest(fid, parseStrictPageGte2(forumHtml[2])) }
			: null;
	}

	const threadHtml = THREAD_HTML_RE.exec(pathname);
	if (threadHtml) {
		const tid = parseStrictPositiveId(threadHtml[1]);
		if (tid == null) return null;
		const pid = allowFragmentPid ? parseLegacyPidHash(url.hash) : null;
		if (pid != null) return buildPostLocateDest(pid, tid);
		return { destination: buildThreadDest(tid, parseStrictPageGte2(threadHtml[2]), null) };
	}

	const userHtml = USER_HTML_RE.exec(pathname);
	if (userHtml) {
		const uid = parseStrictPositiveId(userHtml[1]);
		return uid != null ? { destination: `/users/${uid}` } : null;
	}

	return null;
}

function resolveViewthreadParams(url: URL, allowFragmentPid: boolean): LegacyDiscuzTarget | null {
	const tid = parseStrictPositiveId(url.searchParams.get("tid"));
	const pid = extractPid(url, allowFragmentPid);
	if (pid != null) return buildPostLocateDest(pid, tid);
	if (tid == null) return null;
	const page = parseStrictPageGte2(url.searchParams.get("page"));
	const returnFid = parseStrictPositiveId(url.searchParams.get("fid"));
	return { destination: buildThreadDest(tid, page, returnFid) };
}

function resolveForumDisplayParams(url: URL): LegacyDiscuzTarget | null {
	const fid = parseStrictPositiveId(url.searchParams.get("fid"));
	if (fid == null) return null;
	return { destination: buildForumDest(fid, parseStrictPageGte2(url.searchParams.get("page"))) };
}

function resolveForumPhp(url: URL, allowFragmentPid: boolean): LegacyDiscuzTarget | null {
	const mod = (url.searchParams.get("mod") ?? "").toLowerCase();
	if (mod === "forumdisplay") return resolveForumDisplayParams(url);
	if (mod === "viewthread") return resolveViewthreadParams(url, allowFragmentPid);
	if (mod === "redirect") return resolveRedirectParams(url);
	return null;
}

function resolveFramePhp(url: URL, allowFragmentPid: boolean): LegacyDiscuzTarget | null {
	const rawReferer = url.searchParams.get("referer");
	if (!rawReferer || rawReferer.length > MAX_LEGACY_URL_LENGTH) return null;
	if (hasUnsafeUrlChars(rawReferer)) return null;
	let inner: URL;
	try {
		inner = new URL(rawReferer);
	} catch {
		return null;
	}
	if (!isAllowedAbsoluteLegacyUrl(inner)) return null;
	return resolvePathInternal(inner, allowFragmentPid, false);
}

function resolvePathInternal(
	url: URL,
	allowFragmentPid: boolean,
	allowFrameUnwrap: boolean,
): LegacyDiscuzTarget | null {
	const staticTarget = resolveStaticHtmlPath(url, allowFragmentPid);
	if (staticTarget) return staticTarget;

	switch (url.pathname.toLowerCase()) {
		case "/viewthread.php":
			return resolveViewthreadParams(url, allowFragmentPid);
		case "/forumdisplay.php":
			return resolveForumDisplayParams(url);
		case "/redirect.php":
			return resolveRedirectParams(url);
		case "/space.php": {
			const uid = parseStrictPositiveId(url.searchParams.get("uid"));
			return uid != null ? { destination: `/users/${uid}` } : null;
		}
		case "/home.php": {
			if ((url.searchParams.get("mod") ?? "").toLowerCase() !== "space") return null;
			const uid = parseStrictPositiveId(url.searchParams.get("uid"));
			return uid != null ? { destination: `/users/${uid}` } : null;
		}
		case "/forum.php":
			return resolveForumPhp(url, allowFragmentPid);
		case "/frame.php":
			return allowFrameUnwrap ? resolveFramePhp(url, allowFragmentPid) : null;
		default:
			return null;
	}
}

/**
 * Resolve a legacy Discuz request URL (already matched to this site) to its canonical target.
 */
export function resolveLegacyDiscuzPath(
	url: URL,
	options: ResolveLegacyDiscuzOptions = {},
): LegacyDiscuzTarget | null {
	if (url.href.length > MAX_LEGACY_URL_LENGTH) return null;
	return resolvePathInternal(url, options.allowFragmentPid === true, true);
}

/**
 * Rewrite an `<a href>` attribute found in historical post HTML if (and only if)
 * it targets `bbs.tongji.net` or an explicit relative Discuz script/static path.
 *
 * Returns a canonical relative destination (always starting with single `/`),
 * or `null` when the link is external, malformed, oversized, or unrecognized.
 */
export function rewriteLegacyInternalHref(rawHref: string | null | undefined): string | null {
	if (!rawHref) return null;
	const trimmed = rawHref.trim();
	if (trimmed === "" || trimmed.length > MAX_LEGACY_URL_LENGTH) return null;
	if (hasUnsafeUrlChars(trimmed)) return null;
	if (trimmed.startsWith("//")) return null;

	let parsed: URL;
	if (/^https?:\/\//i.test(trimmed)) {
		try {
			parsed = new URL(trimmed);
		} catch {
			return null;
		}
		if (!isAllowedAbsoluteLegacyUrl(parsed)) return null;
	} else if (RELATIVE_LEGACY_PREFIX_RE.test(trimmed)) {
		const normalized = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
		try {
			parsed = new URL(normalized, "https://bbs.tongji.net");
		} catch {
			return null;
		}
	} else {
		return null;
	}

	const resolved = resolvePathInternal(parsed, true, true);
	if (!resolved) return null;
	if (!resolved.destination.startsWith("/") || resolved.destination.startsWith("//")) return null;
	return resolved.destination;
}
