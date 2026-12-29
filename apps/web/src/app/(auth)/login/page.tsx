import type { Metadata } from "next";
import { auth } from "@/auth";
import { fetchPublicSettings, getStr } from "@/viewmodels/forum/settings.server";
import AlreadyLoggedIn from "./already-logged-in";
import LoginForm from "./login-form";

const AUTH_ROBOTS: Metadata["robots"] = { index: false, follow: false };

export async function generateMetadata(): Promise<Metadata> {
	try {
		const settings = await fetchPublicSettings();
		const homeLabel = getStr(settings, "general.site.home_label", "同济网论坛");
		return { title: `登录 - ${homeLabel}`, robots: AUTH_ROBOTS };
	} catch {
		return { title: "登录 - 同济网论坛", robots: AUTH_ROBOTS };
	}
}

/** Server component — show "已登录" card when session exists, login form otherwise. */
export default async function ForumLoginPage() {
	const session = await auth();
	const provider = session?.user ? (session.user as { provider?: string }).provider : undefined;

	if (session && provider === "credentials") {
		const username = session.user?.name ?? "";
		return <AlreadyLoggedIn username={username} />;
	}

	return <LoginForm />;
}
