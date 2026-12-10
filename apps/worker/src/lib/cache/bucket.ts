// Bucket builders for cache keys.
//
// See docs/20 §3.2 for audience scope and current permission checks.
//
// CRITICAL: `UserRole` is non-monotonic (`User=0, Admin=1, SuperMod=2,
// Mod=3`). All comparisons MUST be `===` enumerations, never `<=`. `admin`
// is independent from `staff` — folding Admin into `staff` would leak
// admin-only forums to mods.

import type { VisibilityContext } from "@ellie/types";
import { UserRole } from "@ellie/types";
import type { ViewerBucket, VisibilityBucket } from "./keys";

export function computeVisibilityBucket(visCtx: VisibilityContext): VisibilityBucket {
	if (!visCtx.isLoggedIn) return "anon";
	if (visCtx.role === UserRole.Admin) return "admin";
	if (visCtx.role === UserRole.Mod || visCtx.role === UserRole.SuperMod) return "staff";
	return "member";
}

export function computeViewerBucket(visCtx: VisibilityContext): ViewerBucket {
	if (!visCtx.isLoggedIn) return "public";
	if (
		visCtx.role === UserRole.Mod ||
		visCtx.role === UserRole.SuperMod ||
		visCtx.role === UserRole.Admin
	) {
		return "staff";
	}
	return "public";
}
