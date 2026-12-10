export interface Env {
	API_KEY: string;
	ADMIN_API_KEY: string;
	DB: D1Database;
	ENVIRONMENT: string;
	DEPLOYMENT_FREEZE?: string;
	JWT_SECRET: string;
	KV: KVNamespace;
	R2: R2Bucket;
	ALLOWED_ORIGINS?: string;
	/** Legacy binding, ignored; use CACHE_DISABLED_FAMILIES for a scoped fallback. */
	USE_KV_USER_CACHE?: string;
	CACHE_DISABLED_FAMILIES?: string;
	/**
	 * HMAC key for email-verification codes (docs/17 §6.2).
	 * 6-digit codes are too small to resist offline brute-force after KV
	 * exfiltration; HMAC with a server secret prevents that. Set via
	 * `cf workers secrets update EMAIL_VERIFY_HMAC_KEY --worker ellie`.
	 *
	 * Optional in the type because phase 3 only needs it for the new
	 * email-verification handlers; other handlers continue to ignore it.
	 */
	EMAIL_VERIFY_HMAC_KEY?: string;
	DOVE_BASE_URL?: string;
	DOVE_PROJECT_ID?: string;
	DOVE_WEBHOOK_TOKEN?: string;
	DOVE_TEMPLATE_SLUG?: string;
	/**
	 * API key for the IP-lookup upstream at `https://echo.nocoo.cloud/api/ip`
	 * (Phase G.6, see docs/20 §ip-lookup). Sent as `X-Api-Key` header.
	 *
	 * Set ONLY via `cf workers secrets update IP_LOOKUP_API_KEY --worker ellie` — do NOT add to
	 * tracked `.dev.vars` / `.dev.vars.example` (admin BFF must never touch
	 * this secret). When unset, the admin ip-lookup handler returns 503
	 * `IP_LOOKUP_NOT_CONFIGURED` so the UI can show a clean configuration
	 * notice instead of leaking unauthenticated upstream calls.
	 */
	IP_LOOKUP_API_KEY?: string;
	/**
	 * Shared secret for POST /api/internal/statistics/batch. Verified
	 * constant-time against X-Ellie-Statistics-Key before the Key A/B
	 * router. Web holds the same value as WEB_STATISTICS_WRITE_KEY.
	 * Missing configuration fails closed. Never accept API_KEY here.
	 */
	WEB_STATISTICS_WRITE_KEY?: string;
	/**
	 * HMAC secret for Cap.js challenges hosted in this Worker (capjs-core).
	 * Set via `cf workers secrets update CAP_SECRET --worker ellie`. Missing configuration
	 * fails closed: challenge/redeem return 503 and business handlers
	 * reject captcha-gated writes.
	 */
	CAP_SECRET?: string;
}

export interface CFRequest extends Request {
	cf?: IncomingRequestCfProperties;
}
