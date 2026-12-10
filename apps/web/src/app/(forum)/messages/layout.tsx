import type { ReactNode } from "react";
import { CredentialsOnlyNotice } from "@/components/forum/credentials-only-notice";
import { getSessionProvider } from "@/lib/forum-auth";

export default async function MessagesLayout({ children }: { children: ReactNode }) {
	const provider = await getSessionProvider();

	if (!provider) {
		return null;
	}

	// Google OAuth users cannot use private messages (no Worker JWT)
	if (provider !== "credentials") {
		return <CredentialsOnlyNotice feature="站内信" />;
	}

	return <>{children}</>;
}
