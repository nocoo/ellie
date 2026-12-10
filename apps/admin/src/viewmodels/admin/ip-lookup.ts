import { ApiError } from "@ellie/shared";
import { apiClient } from "@/lib/api-client";

export interface IpLookupNormalized {
	country: string | null;
	countryIso2: string | null;
	region: string | null;
	city: string | null;
	isp: string | null;
	asn: string | null;
	org: string | null;
}

export interface IpLookupResult {
	ip: string;
	cached: boolean;
	normalized: IpLookupNormalized;
	raw: Record<string, unknown>;
	rawTruncated: boolean;
	fetchedAt: number;
}

export interface IpLookupErrorReason {
	reason?: "missing" | "malformed" | "private" | "reserved" | "upstream_invalid";
}

export async function lookupIp(ip: string): Promise<IpLookupResult> {
	const res = await apiClient.get<IpLookupResult>("/api/admin/ip-lookup", { ip });
	return res.data;
}

/**
 * One-line summary suitable for inline meta cards: "City, Region, Country
 * (ISP)" with `null` segments dropped. Returns "未知" when nothing is
 * available so the UI never shows an empty string.
 */
export function formatIpLookupSummary(n: IpLookupNormalized): string {
	const parts = [n.city, n.region, n.country].filter((s): s is string => !!s);
	const head = parts.join(", ");
	const tail = n.isp ? ` (${n.isp})` : "";
	const out = `${head}${tail}`.trim();
	return out || "未知";
}

/**
 * Map an `INVALID_IP` `details.reason` to a Chinese label for the UI.
 * Unknown reasons fall back to a generic "IP 无效" so we never surface
 * a raw enum value.
 */
export function describeInvalidIpReason(reason: string | undefined): string {
	switch (reason) {
		case "missing":
			return "未提供 IP";
		case "malformed":
			return "IP 格式错误";
		case "private":
			return "私网地址";
		case "reserved":
			return "保留地址";
		case "upstream_invalid":
			return "上游判定 IP 无效";
		default:
			return "IP 无效";
	}
}

/**
 * Map any error thrown by `lookupIp` to a Chinese, user-facing message.
 * Layered by `ApiError.code` per docs/20 §13A.1; falls back to the error
 * message (or a generic label) for non-ApiError values so the UI never
 * surfaces raw stack traces.
 */
export function describeIpLookupError(err: unknown): string {
	if (err instanceof ApiError) {
		switch (err.code) {
			case "INVALID_IP": {
				const reason =
					typeof err.details?.reason === "string" ? (err.details.reason as string) : undefined;
				return describeInvalidIpReason(reason);
			}
			case "IP_LOOKUP_NOT_CONFIGURED":
				return "IP 查询服务未配置";
			case "IP_LOOKUP_TIMEOUT":
				return "上游超时，请稍后重试";
			case "IP_LOOKUP_PARSE_FAILED":
				return "上游响应解析失败";
			case "IP_LOOKUP_TRANSPORT_ERROR":
				return "网络错误，请稍后重试";
			default:
				if (err.code.startsWith("IP_LOOKUP_UPSTREAM_")) {
					return `上游错误（${err.code.replace("IP_LOOKUP_UPSTREAM_", "")}）`;
				}
				return err.message || "查询失败";
		}
	}
	if (err instanceof Error && err.message) return err.message;
	return "查询失败";
}
