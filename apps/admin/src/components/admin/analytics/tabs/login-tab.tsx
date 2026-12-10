"use client";

import { LoginAttemptsPanel } from "@/components/admin/analytics/login-attempts-panel";

export function LoginTab(): React.JSX.Element {
	return (
		<div className="space-y-4 md:space-y-6">
			<LoginAttemptsPanel />
		</div>
	);
}
