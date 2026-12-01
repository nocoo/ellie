/**
 * Legacy Discuz URL → canonical path-segment URL.
 *
 * Single-source-of-truth for the four legacy URL shapes we 301 to the
 * canonical forum / thread routes:
 *
 *   A. HTML forum list:   /forum-:fid-:page.html
 *   B. HTML thread:       /thread-:tid-:page-:extra.html
 *   C. PHP forum list:    /forum.php?mod=forumdisplay&fid=:fid[&page=:page]
 *   D. PHP thread:        /forum.php?mod=viewthread&tid=:tid[&page=:page][&fid=:fid]
 *
 * Plus a query-page canonicalize pass so the OLD internal canonical
 * (`/forums/:fid?page=N`, `/threads/:tid?page=N`) is single-hop 301'd
 * to the NEW path-segment canonical (`/forums/:fid/:page`,
 * `/threads/:tid/:page`).
 *
 * # Canonical contract (frozen — reviewer pin)
 *
 *   - page 1 / missing page         → bare path  (e.g. `/forums/306`)
 *   - page >= 2                     → path segment (e.g. `/forums/306/2`)
 *   - non-positive / non-integer page → bare path (we never 301 to a
 *     fake page; the page route will 404)
 *
 * # Trust-edge contract
 *
 *   - The destination string is constructed from a WHITELIST: `fid`,
 *     `tid`, `page`, `mod`, plus the explicit `fid` for `returnTo`,
 *     plus the per-target preserved allowlist (`typeId` for forum,
 *     `returnTo` for thread) on the query-page / page-one canonicalize
 *     paths.
 *   - `extra`, `mobile`, `from`, `fromuid`, `cursor`, `direction`,
 *     `last`, and ANY other field on the input URL are dropped.
 *   - Allowlisted values are themselves shape-validated (`typeId` is a
 *     positive integer; `returnTo` is a same-site canonical
 *     `/forums/{fid}[/{page>=2}]` path). Malformed values are dropped,
 *     so canonical destinations never carry junk.
 *   - The original `url.search` is NEVER passed through.
 *
 * # returnTo
 *
 *   Three rules cover every shape:
 *
 *   1. `forum.php?mod=viewthread&tid=...&fid=NNN` (independent `fid`
 *      query param matching `^[1-9]\d*$`) GENERATES a fresh
 *      `?returnTo=/forums/NNN`.
 *   2. Query-page canonicalize (`/threads/:tid?page=N&returnTo=...`)
 *      and the page-one canonicalize (`/threads/:tid/1?returnTo=...`)
 *      PRESERVE an existing `returnTo` ONLY when it matches the
 *      `validateReturnTo` canonical shape (`/forums/{fid}` or
 *      `/forums/{fid}/{page>=2}`). Off-site, leading-zero, page=1
 *      segment, embedded `?`/`#`, or extra path segments are dropped.
 *   3. The HTML thread form (`thread-:tid-:p-:e`) NEVER emits
 *      returnTo — the trailing `extra` segment is the Discuz internal
 *      hash, not a forum id, and there is no other independent fid
 *      to derive from.
 *
 *   `returnTo` is appended via `URLSearchParams.toString()` to
 *   guarantee percent-encoding of the `/forums/NNN` path.
 *
 * # Pure
 *
 *   No I/O, no env, no headers. Caller (proxy.ts) feeds the request
 *   URL; this helper decides whether to redirect.
 */

import { parseStrictPageGte2, parseStrictPositiveId, resolveLegacyDiscuzPath } from "@ellie/shared";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface LegacyRedirect {
	/** Destination path + query (no origin). Always starts with `/`. */
	destination: string;
	/** Omitted for permanent 301 redirects; 302 for dynamic post/lastpost resolution. */
	status?: 302;
}

// ---------------------------------------------------------------------------
// Path patterns (canonicalize-only; legacy Discuz shapes live in @ellie/shared)
// ---------------------------------------------------------------------------

/** /forums/{fid}  — query-page canonicalize source */
const FORUMS_BARE_RE = /^\/forums\/(\d+)\/?$/;
/** /threads/{tid} — query-page canonicalize source */
const THREADS_BARE_RE = /^\/threads\/(\d+)\/?$/;
/** /forums/{fid}/{page}  — path-segment page=1 canonicalize source */
const FORUMS_PAGE_RE = /^\/forums\/(\d+)\/(\d+)$/;
/** /threads/{tid}/{page} — path-segment page=1 canonicalize source */
const THREADS_PAGE_RE = /^\/threads\/(\d+)\/(\d+)$/;

// ---------------------------------------------------------------------------
// Destination builders
// ---------------------------------------------------------------------------

function buildForumDest(fid: number, page: number | null): string {
	const base = `/forums/${fid}`;
	return page != null && page >= 2 ? `${base}/${page}` : base;
}

function buildThreadDest(tid: number, page: number | null): string {
	const base = `/threads/${tid}`;
	return page != null && page >= 2 ? `${base}/${page}` : base;
}

// ---------------------------------------------------------------------------
// Query allowlist helpers
// ---------------------------------------------------------------------------

function pickStringQuery(url: URL, key: string): string | null {
	const v = url.searchParams.get(key);
	if (v == null || v === "") return null;
	return v;
}

function buildForumPreservedQuery(url: URL): string {
	const typeId = pickStringQuery(url, "typeId");
	if (typeId == null) return "";
	if (parseStrictPositiveId(typeId) == null) return "";
	const params = new URLSearchParams();
	params.set("typeId", typeId);
	return `?${params.toString()}`;
}

function isCanonicalReturnTo(raw: string): boolean {
	if (raw === "" || raw.length > 64 || !raw.startsWith("/forums/")) return false;
	if (raw.includes("?") || raw.includes("#")) return false;
	const tail = raw.slice("/forums/".length);
	const seg = tail.split("/");
	if (seg.length === 1) return parseStrictPositiveId(seg[0]) != null;
	if (seg.length === 2)
		return parseStrictPositiveId(seg[0]) != null && parseStrictPageGte2(seg[1]) != null;
	return false;
}

function buildThreadPreservedQuery(url: URL): string {
	const returnTo = pickStringQuery(url, "returnTo");
	if (returnTo == null) return "";
	if (!isCanonicalReturnTo(returnTo)) return "";
	const params = new URLSearchParams();
	params.set("returnTo", returnTo);
	return `?${params.toString()}`;
}

/** E. /forums/:fid?page=N → path-segment canonical. */
function resolveForumsQueryPage(url: URL): LegacyRedirect | null {
	const m = FORUMS_BARE_RE.exec(url.pathname);
	if (!m) return null;
	const fid = parseStrictPositiveId(m[1]);
	if (fid == null) return null;
	if (!url.searchParams.has("page")) return null;
	const page = parseStrictPageGte2(url.searchParams.get("page"));
	return { destination: buildForumDest(fid, page) + buildForumPreservedQuery(url) };
}

/** F. /threads/:tid?page=N → path-segment canonical. */
function resolveThreadsQueryPage(url: URL): LegacyRedirect | null {
	const m = THREADS_BARE_RE.exec(url.pathname);
	if (!m) return null;
	const tid = parseStrictPositiveId(m[1]);
	if (tid == null) return null;
	if (!url.searchParams.has("page")) return null;
	const page = parseStrictPageGte2(url.searchParams.get("page"));
	return { destination: buildThreadDest(tid, page) + buildThreadPreservedQuery(url) };
}

/** G. /forums/:fid/1 → /forums/:fid (path-segment page=1 canonicalize). */
function resolveForumsPageOne(url: URL): LegacyRedirect | null {
	const m = FORUMS_PAGE_RE.exec(url.pathname);
	if (!m) return null;
	const fid = parseStrictPositiveId(m[1]);
	if (fid == null) return null;
	if (m[2] !== "1") return null;
	return { destination: buildForumDest(fid, null) + buildForumPreservedQuery(url) };
}

/** H. /threads/:tid/1 → /threads/:tid. Same rationale as G. */
function resolveThreadsPageOne(url: URL): LegacyRedirect | null {
	const m = THREADS_PAGE_RE.exec(url.pathname);
	if (!m) return null;
	const tid = parseStrictPositiveId(m[1]);
	if (tid == null) return null;
	if (m[2] !== "1") return null;
	return { destination: buildThreadDest(tid, null) + buildThreadPreservedQuery(url) };
}

// ---------------------------------------------------------------------------
// Public entry
// ---------------------------------------------------------------------------

export function resolveLegacyDiscuzRedirect(url: URL): LegacyRedirect | null {
	return (
		resolveLegacyDiscuzPath(url) ??
		resolveForumsQueryPage(url) ??
		resolveThreadsQueryPage(url) ??
		resolveForumsPageOne(url) ??
		resolveThreadsPageOne(url)
	);
}
