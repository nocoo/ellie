"use client";

import { useEffect, useState } from "react";
import { fetchFeatureFlags } from "@/lib/forum-browser-api";
import { createTtlCache } from "@/lib/ttl-cache";

const FEATURE_DEFAULTS: Record<string, string> = {
	"features.content.allow_new_thread": "true",
	"features.content.allow_reply": "true",
	"features.access.maintenance_mode": "false",
	"features.access.maintenance_message": "系统正在维护中，请稍后再试",
	"features.access.require_login": "false",
};

interface FeatureFlags {
	canCreateThread: boolean;
	canReply: boolean;
	isMaintenanceMode: boolean;
	maintenanceMessage: string;
	requireLogin: boolean;
	isLoading: boolean;
}

type FeatureFlagData = Record<string, string | number | boolean>;

export const featureFlagsCache = createTtlCache<FeatureFlagData>({
	expirationMs: 60_000,
	load: (_key, opts) => fetchFeatureFlags({ signal: opts?.signal }),
});

export function useFeatureFlags(): FeatureFlags {
	const initial = featureFlagsCache.peek();
	const [data, setData] = useState<FeatureFlagData | null>(initial ?? null);
	const [isLoading, setIsLoading] = useState(initial === undefined);

	useEffect(() => {
		let cancelled = false;

		featureFlagsCache
			.get()
			.then((result) => {
				if (cancelled) return;
				setData(result);
				setIsLoading(false);
			})
			.catch((err) => {
				if (!cancelled) {
					console.error("Failed to fetch feature flags:", err);
					setIsLoading(false);
				}
			});

		return () => {
			cancelled = true;
		};
	}, []);

	const getValue = (key: string): string => {
		const val = data?.[key];
		if (val === undefined || val === null) {
			return FEATURE_DEFAULTS[key] ?? "";
		}
		return String(val);
	};

	return {
		canCreateThread: getValue("features.content.allow_new_thread") !== "false",
		canReply: getValue("features.content.allow_reply") !== "false",
		isMaintenanceMode: getValue("features.access.maintenance_mode") === "true",
		maintenanceMessage: getValue("features.access.maintenance_message"),
		requireLogin: getValue("features.access.require_login") === "true",
		isLoading,
	};
}
