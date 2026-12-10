import { CACHE_TTL_SECONDS, type CacheTier } from "@ellie/types";

// KV registry — data-only source of truth for every KV key family written by the Worker.
// No `env`, no I/O, no runtime cache imports.

export type KvCategory =
	| "cache"
	| "gen"
	| "session"
	| "rate-limit"
	| "stats"
	| "sticky-stats"
	| "snapshot"
	| "throttle";

export type KvStatus = "shipped";
export type KvNameSensitivity = "public" | "mask" | "hide";
export type KvValueSensitivity = "public" | "mask-value" | "no-read";
export type KvKeyKind = "prefix" | "exact";

export type KvRefreshAction =
	| { kind: "bump-forum-tree" }
	| { kind: "bump-thread-list-all" }
	| { kind: "bump-thread-list-forum"; requires: ["forumId"] }
	| { kind: "bump-thread-meta"; requires: ["threadId"] }
	| { kind: "bump-post-list"; requires: ["threadId"] }
	| { kind: "bump-digest" }
	| { kind: "delete-literal"; requires: ["key"] }
	| { kind: "delete-user-mini"; requires: ["userId"] }
	| { kind: "none" };

export interface KvFamilySpec {
	family: string;
	displayName: string;
	category: KvCategory;
	status: KvStatus;
	listPrefix: string;
	keyKind?: KvKeyKind;
	pattern: string;
	ttl: number | "sticky" | "variable";
	tier?: CacheTier;
	loader?:
		| "reading"
		| "peripheral"
		| "forum"
		| "ip"
		| "admin"
		| "catalog"
		| "user"
		| "private"
		| "admin-report";
	nameSensitivity: KvNameSensitivity;
	valueSensitivity: KvValueSensitivity;
	refresh: KvRefreshAction;
	genKeys?: string[];
	description: string;
}

const NONE: KvRefreshAction = { kind: "none" };

function businessFamily(
	family: string,
	displayName: string,
	tier: CacheTier,
	loader: NonNullable<KvFamilySpec["loader"]>,
	description: string,
	overrides: Partial<KvFamilySpec> = {},
): KvFamilySpec {
	return {
		family,
		displayName,
		category: "cache",
		status: "shipped",
		listPrefix: `cache:v3:${family}:`,
		pattern: `cache:v3:${family}:<sha256>`,
		ttl: CACHE_TTL_SECONDS[tier],
		tier,
		loader,
		nameSensitivity: "public",
		valueSensitivity: "public",
		refresh: NONE,
		description,
		...overrides,
	};
}

function genFamily(
	family: string,
	displayName: string,
	listPrefix: string,
	pattern: string,
	description: string,
	overrides: Partial<KvFamilySpec> = {},
): KvFamilySpec {
	return {
		family,
		displayName,
		category: "gen",
		status: "shipped",
		listPrefix,
		pattern,
		ttl: "sticky",
		nameSensitivity: "public",
		valueSensitivity: "public",
		refresh: NONE,
		description,
		...overrides,
	};
}

function runtimeFamily(
	family: string,
	displayName: string,
	category: KvCategory,
	listPrefix: string,
	pattern: string,
	ttl: KvFamilySpec["ttl"],
	description: string,
	overrides: Partial<KvFamilySpec> = {},
): KvFamilySpec {
	return {
		family,
		displayName,
		category,
		status: "shipped",
		listPrefix,
		pattern,
		ttl,
		nameSensitivity: "public",
		valueSensitivity: "public",
		refresh: NONE,
		description,
		...overrides,
	};
}

function rateLimitFamily(
	family: string,
	displayName: string,
	ttl: number,
	description: string,
): KvFamilySpec {
	return runtimeFamily(
		family,
		displayName,
		"rate-limit",
		`${family}:`,
		`${family}:<ip>`,
		ttl,
		description,
		{
			nameSensitivity: "mask",
			valueSensitivity: "mask-value",
		},
	);
}

export const KV_REGISTRY: readonly KvFamilySpec[] = [
	runtimeFamily(
		"monitor:snapshot",
		"管理员手动快照",
		"stats",
		"admin:kv:snapshot:v1",
		"admin:kv:snapshot:v1",
		"sticky",
		"Latest bounded metadata snapshot; replaced only by an explicit administrator capture.",
		{ keyKind: "exact" },
	),
	...["user:self", "user:checkin", "user:posting-preview", "pm:list", "pm:entity", "pm:unread"].map(
		(family): KvFamilySpec =>
			businessFamily(
				family,
				family,
				"SHORT",
				"private",
				"Private display data scoped to the original user; fresh authentication/ownership checks before response. Preview is restricted; management never performs read/visit effects.",
				{
					...(family === "user:self"
						? { listPrefix: "user:self:v2:", pattern: "user:self:v2:<userId>" }
						: family === "user:checkin"
							? { listPrefix: `${family}:`, pattern: `${family}:<userId>` }
							: {}),
					valueSensitivity: "mask-value",
				},
			),
	),
	businessFamily(
		"admin:display",
		"后台查询展示",
		"SHORT",
		"admin-report",
		"Static normalized administrative displays; operation checks stay authoritative.",
	),
	businessFamily(
		"admin:analytics",
		"后台统计与历史聚合",
		"MEDIUM",
		"admin-report",
		"On-demand maintained totals, KPI snapshots and date-range aggregates; invalidated after completed recalibration.",
		{ genKeys: ["stats:reports:gen"] },
	),
	...["admin:settings", "admin:users:staff", "admin:thread-types"].map((family) =>
		businessFamily(
			family,
			family,
			"SHORT",
			"admin",
			"Static administrative display; writes and authorization remain authoritative.",
		),
	),
	genFamily(
		"gen:pm:user",
		"Mailbox generation",
		"pm:user:gen:",
		"pm:user:gen:<userId>",
		"Per-user mailbox mutations; no credential data.",
		{ valueSensitivity: "no-read" },
	),
	genFamily(
		"gen:stats:reports",
		"Report generation",
		"stats:reports:gen",
		"stats:reports:gen",
		"Changed only after completed statistics recalibration.",
		{ keyKind: "exact", valueSensitivity: "no-read" },
	),
	genFamily(
		"gen:admin:entity",
		"Admin entity generation",
		"admin:entity:gen:",
		"admin:entity:gen:<resource>",
		"Scoped administrative resource mutation epoch.",
		{ valueSensitivity: "no-read" },
	),
	businessFamily(
		"search:threads",
		"主题搜索",
		"SHORT",
		"catalog",
		"Normalized terms/cursors/limit and audience; membership only, current ACL gates before entity projection.",
	),
	businessFamily(
		"digest:list",
		"精华分页索引",
		"LONG",
		"catalog",
		"All valid forum/year/level/cursor combinations with shared entities.",
	),
	businessFamily(
		"user:threads",
		"用户主题历史",
		"SHORT",
		"user",
		"All history cursors; current thread/forum and anonymous-author gates precede composition.",
	),
	businessFamily(
		"user:posts",
		"用户回复历史",
		"SHORT",
		"user",
		"Membership only; shared post/thread entities and current gates.",
	),
	businessFamily(
		"user:digest",
		"用户精华历史",
		"SHORT",
		"user",
		"All history cursors with the original viewer scope.",
	),
	businessFamily(
		"user:search",
		"用户搜索",
		"HOUR",
		"user",
		"Normalized prefix search; active users only.",
	),
	businessFamily(
		"user:stats",
		"用户动态统计",
		"SHORT",
		"user",
		"User counters and check-in display; actual writes validate current rows.",
		{ listPrefix: "user:stats:", pattern: "user:stats:<id>" },
	),
	businessFamily(
		"admin:entity:count",
		"后台筛选总数",
		"HOUR",
		"admin",
		"Filter-only totals shared across pages and sorts; invalidated with administrative entity mutations.",
	),
	businessFamily(
		"admin:entity:list",
		"后台实体列表",
		"SHORT",
		"admin",
		"Static admin entity configurations and normalized filters; Key B is checked on every request.",
	),
	businessFamily(
		"admin:entity:detail",
		"后台实体详情",
		"SHORT",
		"admin",
		"Admin field projections only; credentials excluded. Writes always validate current D1 state.",
	),
	businessFamily(
		"thread:entity",
		"主题稳定字段",
		"MEDIUM",
		"reading",
		"Internal raw entity; current thread/forum permission gates precede every response.",
		{ refresh: { kind: "bump-thread-meta", requires: ["threadId"] } },
	),
	businessFamily(
		"thread:list",
		"主题分页与公告索引",
		"SHORT",
		"reading",
		"Independent page memberships and per-forum/type totals; all normalized page/cursor/filter combinations and global announcements are shared without renewing dependencies.",
		{ refresh: { kind: "bump-thread-list-forum", requires: ["forumId"] } },
	),
	businessFamily(
		"post:entity",
		"回帖正文",
		"MEDIUM",
		"reading",
		"Internal raw post entity; current deletion and ownership gates precede response.",
	),
	businessFamily(
		"post:page",
		"回帖分页索引",
		"SHORT",
		"reading",
		"IDs and positions for all valid cursors and limits.",
		{ refresh: { kind: "bump-post-list", requires: ["threadId"] } },
	),
	businessFamily(
		"post:attachments",
		"附件元数据",
		"LONG",
		"reading",
		"Per-post attachment metadata; download authorization stays current.",
	),
	businessFamily(
		"post:comments",
		"帖子评论",
		"MEDIUM",
		"reading",
		"Per-post rows and limit; private IP fields are never stored.",
	),
	businessFamily(
		"post:ratings",
		"评分汇总",
		"MEDIUM",
		"reading",
		"Per-post aggregate; rating quotas use authoritative writes.",
	),
	businessFamily(
		"post:rating-rows",
		"评分明细",
		"MEDIUM",
		"reading",
		"Per-post active rating rows; response author projection stays request-scoped.",
	),
	...["post:entity", "post:attachments", "recommended"].map((family) =>
		genFamily(
			`gen:${family}`,
			`${family} generation`,
			`${family}:gen:`,
			`${family}:gen:<id>`,
			"Scoped mutation epoch, never a business snapshot.",
			{ valueSensitivity: "no-read" },
		),
	),
	businessFamily(
		"forum:tree:v2",
		"Forum tree (visibility-bucketed)",
		"HOUR",
		"forum",
		"Cached forum hierarchy per visibility bucket. Bumped by forum CRUD.",
		{
			listPrefix: "forum:tree:v2:",
			pattern: "forum:tree:v2:<bucket>:g<forumTreeGen>",
			refresh: { kind: "bump-forum-tree" },
			genKeys: ["forum:tree:gen"],
		},
	),
	businessFamily(
		"user:mini:v3",
		"User mini profile (v3, path-only)",
		"LONG",
		"peripheral",
		"Path-only user mini cache with explicit avatarPath and batched profile hydration.",
		{
			listPrefix: "user:mini:v3:",
			pattern: "user:mini:v3:<userId>",
			refresh: { kind: "delete-user-mini", requires: ["userId"] },
		},
	),
	businessFamily(
		"ip-lookup",
		"IP lookup result (echo.nocoo.cloud)",
		"LONG",
		"ip",
		"Read-through cache of admin ip-lookup queries (handlers/admin/ip-lookup.ts). Suffix is the queried IP. Populated only via the admin handler — public callers never touch this prefix.",
		{
			listPrefix: "ip-lookup:",
			pattern: "ip-lookup:<ip>",
			nameSensitivity: "mask",
			valueSensitivity: "mask-value",
			refresh: { kind: "delete-literal", requires: ["key"] },
		},
	),
	businessFamily(
		"digest:stats",
		"Digest stats (per visibility bucket)",
		"LONG",
		"catalog",
		"Shared per-forum/year/level aggregates for stats and filters; current ACL projection and digest generation invalidation.",
		{
			pattern: "cache:v3:digest:stats:<hash>",
			refresh: { kind: "bump-digest" },
			genKeys: ["digest:gen"],
		},
	),
	businessFamily(
		"digest:filters",
		"Digest filters (per visibility bucket)",
		"LONG",
		"catalog",
		"Legacy descriptor retained for management; live filters reuse digest:stats.",
		{
			pattern: "cache:v3:digest:filters:<hash>",
			refresh: { kind: "bump-digest" },
			genKeys: ["digest:gen"],
		},
	),
	businessFamily(
		"recommended:threads",
		"Recommended threads (per forum)",
		"LONG",
		"catalog",
		"Cached recommended threads list for each forum. Invalidated on recommend/unrecommend.",
		{
			pattern: "cache:v3:recommended:threads:<hash>",
			refresh: { kind: "delete-literal", requires: ["key"] },
		},
	),
	businessFamily(
		"thread-types",
		"Thread types (per forum)",
		"LONG",
		"catalog",
		"Cached thread types (主题分类) list for each forum. Invalidated on admin changes.",
		{
			listPrefix: "thread-types:",
			pattern: "thread-types:<forumId>",
			refresh: { kind: "delete-literal", requires: ["key"] },
		},
	),
	businessFamily(
		"settings:all",
		"Settings (all, single key)",
		"LONG",
		"peripheral",
		"Single literal key holding admin settings JSON (lib/settings.ts).",
		{
			listPrefix: "settings:all",
			keyKind: "exact",
			pattern: "settings:all",
			refresh: { kind: "delete-literal", requires: ["key"] },
		},
	),
	runtimeFamily(
		"statistics:daily:v1",
		"Daily statistics base",
		"sticky-stats",
		"statistics:daily:v1",
		"statistics:daily:v1",
		"sticky",
		"Persistent daily statistics rebuilt at 03:00 Asia/Shanghai; foreground reads never recount.",
		{ keyKind: "exact" },
	),
	runtimeFamily(
		"statistics:daily:delta:v1",
		"Daily statistics optimistic overlay",
		"sticky-stats",
		"statistics:daily:v1:delta:",
		"statistics:daily:v1:delta:<version>",
		604800,
		"Approximate mutation overlay scoped to its daily base version; daily rebuild repairs drift.",
	),
	runtimeFamily(
		"activity:recent:v1",
		"Recent topic activity",
		"snapshot",
		"activity:recent:v1",
		"activity:recent:v1",
		"sticky",
		"Bounded 24-hour activity snapshot, updated on posting and rebuilt nightly; current permissions gate every response.",
		{ keyKind: "exact", valueSensitivity: "mask-value" },
	),
	runtimeFamily(
		"statistics:changed:v1",
		"Forums awaiting statistics correction",
		"sticky-stats",
		"statistics:changed:v1:",
		"statistics:changed:v1:<forumId>:<eventId>",
		"sticky",
		"Independent mutation markers acknowledged only after a successful daily statistics publication.",
	),
	runtimeFamily(
		"reading:config:v1",
		"Forum configuration snapshot",
		"snapshot",
		"reading:v1:config:",
		"reading:v1:config:<forumId>:<bucket>",
		86400,
		"Bounded forum configuration restored by the signed reading flow; structural writes invalidate selections.",
	),
	runtimeFamily(
		"reading:recommended:v1",
		"Recommendation ID snapshot",
		"snapshot",
		"reading:v1:recommended:",
		"reading:v1:recommended:<forumId>",
		1800,
		"Recommendation IDs restored by the signed reading flow; recommendation writes invalidate selections.",
	),
	runtimeFamily(
		"reading:page:v1",
		"Hot-page membership snapshot",
		"snapshot",
		"reading:v1:page:",
		"reading:v1:page:<forumId>:<bucket>:<typeId>:<limit>:<page>",
		300,
		"First three pages store membership and order only; current authorization remains a D1 check.",
	),
	runtimeFamily(
		"refresh",
		"Refresh tokens",
		"session",
		"refresh:",
		"refresh:<refreshTokenString>",
		"variable",
		"Per-session refresh tokens (handlers/auth.ts). Key NAME contains the token itself — hidden entirely; only count is shown.",
		{ nameSensitivity: "hide", valueSensitivity: "no-read" },
	),
	runtimeFamily(
		"email_verify",
		"Email verify codes",
		"session",
		"email_verify:",
		"email_verify:<userId>",
		"variable",
		"Email verification code records (lib/email-verify.ts). userId masked. NOTE: prefix overlaps with email_verify_lock — UI filters by exact prefix.",
		{ nameSensitivity: "mask", valueSensitivity: "no-read" },
	),
	runtimeFamily(
		"email_verify_lock",
		"Email verify send-lock",
		"session",
		"email_verify_lock:",
		"email_verify_lock:<userId>",
		"variable",
		"Send-lock to prevent duplicate verification email sends (lib/email-verify.ts).",
		{ nameSensitivity: "mask", valueSensitivity: "no-read" },
	),
	rateLimitFamily(
		"login-ip",
		"Login rate-limit (per IP)",
		3600,
		"Failed login attempt counter per IP (handlers/auth.ts). IP masked (1.2.*.*).",
	),
	rateLimitFamily(
		"login-lockout-ip",
		"Login lockout (per IP)",
		86400,
		"24h IP lockout after repeated login failures (handlers/auth.ts).",
	),
	rateLimitFamily(
		"reg-ip",
		"Register rate-limit (per IP)",
		60,
		"Per-IP registration attempt counter (handlers/auth.ts).",
	),
	rateLimitFamily(
		"chk-usr-ip",
		"Check-username rate-limit (per IP)",
		60,
		"Per-IP username-availability rate-limit (handlers/auth.ts).",
	),
	genFamily(
		"gen:forum:tree",
		"Gen — forum:tree",
		"forum:tree:gen",
		"forum:tree:gen",
		"Generation token for the schema-3 forum tree. Bumped by structural forum writes; the established family name is retained.",
		{ keyKind: "exact", refresh: { kind: "bump-forum-tree" } },
	),
	genFamily(
		"gen:thread:list:all",
		"Gen — thread:list (global)",
		"thread:list:gen:all",
		"thread:list:gen:all",
		"Global thread-list generation for global-announcement changes and explicit group invalidation. Known forum changes use scoped generations.",
		{ keyKind: "exact", refresh: { kind: "bump-thread-list-all" } },
	),
	genFamily(
		"gen:thread:list:per-forum",
		"Gen — thread:list (per-forum)",
		"thread:list:gen:",
		"thread:list:gen:<forumId>",
		"Per-forum thread-list gens. The global `thread:list:gen:all` is split into its own family above so resolveFamilyForKey routes the literal name to the global bumper.",
		{ refresh: { kind: "bump-thread-list-forum", requires: ["forumId"] } },
	),
	genFamily(
		"gen:digest",
		"Gen — digest",
		"digest:gen",
		"digest:gen",
		"Generation token for digest:list membership, bumped by digest-affecting writes.",
		{ keyKind: "exact", refresh: { kind: "bump-digest" } },
	),
	genFamily(
		"gen:thread:meta",
		"Gen — thread:meta",
		"thread:meta:gen:",
		"thread:meta:gen:<threadId>",
		"Per-thread generation for thread:entity snapshots.",
		{ refresh: { kind: "bump-thread-meta", requires: ["threadId"] } },
	),
	genFamily(
		"gen:post:list",
		"Gen — post:list",
		"post:list:gen:",
		"post:list:gen:<threadId>",
		"Per-thread generation for post:page membership, post:entity and post:attachments.",
		{ refresh: { kind: "bump-post-list", requires: ["threadId"] } },
	),
	businessFamily(
		"user:public:v3",
		"用户公开资料",
		"MEDIUM",
		"user",
		"Schema-3 public-user projection, separated into public and staff audiences with the established key name retained.",
		{ listPrefix: "user:public:v3:", pattern: "user:public:v3:<userId>:<viewerBucket>" },
	),
];

export function findFamily(family: string): KvFamilySpec | null {
	for (const spec of KV_REGISTRY) {
		if (spec.family === family) return spec;
	}
	return null;
}

/**
 * Exact (singleton) families win iff `key === listPrefix`; otherwise longest matching `listPrefix`.
 */
export function resolveFamilyForKey(key: string): KvFamilySpec | null {
	for (const spec of KV_REGISTRY) {
		if (spec.keyKind === "exact" && spec.listPrefix === key) {
			return spec;
		}
	}
	let best: KvFamilySpec | null = null;
	let bestLen = -1;
	for (const spec of KV_REGISTRY) {
		if (spec.keyKind === "exact") continue;
		if (key.startsWith(spec.listPrefix) && spec.listPrefix.length > bestLen) {
			best = spec;
			bestLen = spec.listPrefix.length;
		}
	}
	return best;
}

export const KV_PUT_PREFIX_ALLOWLIST: readonly string[] = [
	"activity:recent:v1",
	"statistics:changed:v1:",
	"statistics:daily:v1",
	"statistics:daily:v1:delta:",
	"reading:v1:config:",
	"reading:v1:recommended:",
	"reading:v1:page:",
	"forum:tree:v2:",
	"user:mini:v3:",
	"ip-lookup:",
	"thread-types:",
	"settings:all",
	"refresh:",
	"email_verify:",
	"email_verify_lock:",
	"login-ip:",
	"login-lockout-ip:",
	"reg-ip:",
	"chk-usr-ip:",
	"forum:tree:gen",
	"thread:list:gen:",
	"thread:list:gen:all",
	"digest:gen",
	"thread:meta:gen:",
	"post:list:gen:",
	"admin:entity:gen:",
];

export const KV_PUT_PREFIX_OUT_OF_SCOPE: readonly string[] = [];
