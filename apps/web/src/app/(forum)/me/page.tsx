import { Button } from "@nocoo/basalt/components/button";
import { ArrowUpRight, Settings2 } from "@nocoo/basalt/icons";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmailVerificationCard } from "@/components/forum/email-verification-card";
import { ForumPageHeader } from "@/components/forum/forum-page-header";
import { MeAvatarSection } from "@/components/forum/me-avatar-section";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { resolveCapApiEndpoint } from "@/lib/cap-endpoint";
import { getSelfForumUser, toEmailVerificationUserView } from "@/lib/forum-self";
import { fetchPublicSettings, getStr } from "@/viewmodels/forum/settings.server";

export const metadata: Metadata = { title: "我的账号" };

export default async function MePage() {
	const self = await getSelfForumUser();
	if (!self) {
		// Auth gate — bounce to login with a redirect-back so the user lands
		// on /me after sign-in. Per reviewer guidance: the page is a "logged-in
		// only" surface; do not render a partial / anonymous fallback.
		redirect("/login?redirect=/me");
	}

	const settings = await fetchPublicSettings();
	const homeLabel = getStr(settings, "general.site.home_label", "同济网论坛");
	const breadcrumbs = [
		{ label: homeLabel, href: "/", icon: "home" as const },
		{ label: "我的账号" },
	];

	return (
		<div className="flex flex-col gap-4">
			<Breadcrumbs items={breadcrumbs} />
			<ForumPageHeader
				icon={<Settings2 />}
				title="我的账号"
				description="管理邮箱验证与头像，完善你的社区身份。"
				actions={
					<Button asChild variant="outline">
						<Link prefetch={false} href={`/users/${self.id}`}>
							个人主页
							<ArrowUpRight className="size-4" aria-hidden="true" />
						</Link>
					</Button>
				}
			/>
			<div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
				<section
					id="email"
					aria-labelledby="email-section-heading"
					className="min-w-0 scroll-mt-24"
				>
					<h2 id="email-section-heading" className="sr-only">
						邮箱验证
					</h2>
					<EmailVerificationCard
						user={toEmailVerificationUserView(self)}
						capApiEndpoint={resolveCapApiEndpoint()}
					/>
				</section>

				<section
					id="avatar"
					aria-labelledby="avatar-section-heading"
					className="min-w-0 scroll-mt-24"
				>
					<MeAvatarSection userId={self.id} avatarPath={self.avatarPath} />
				</section>
			</div>
		</div>
	);
}
