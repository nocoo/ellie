"use client";

import { ADMIN_LOGO, SITE_ART } from "@ellie/shared";
import { VERSION_DISPLAY } from "@ellie/types";
import { LoadingScreen } from "@nocoo/basalt/components/loading-screen";
import { LoginBadge, LoginProviderButton, LoginScreen } from "@nocoo/basalt/components/login-badge";
import { useSearchParams } from "next/navigation";
import { type CSSProperties, Suspense } from "react";
import { useFormStatus } from "react-dom";
import { HeaderActions } from "@/components/layout/header-actions";
import { signInWithGoogle } from "./actions";

function GoogleSignInButton() {
	const { pending } = useFormStatus();
	return (
		<LoginProviderButton type="submit" provider="google" variant="secondary" loading={pending}>
			使用 Google 登录
		</LoginProviderButton>
	);
}

function LoginContent() {
	const error = useSearchParams().get("error");
	const errorMessage = error
		? error === "AccessDenied"
			? "您的账号无权访问此应用。"
			: "登录失败，请重试。"
		: undefined;

	return (
		<LoginScreen
			className="admin-campus isolate"
			style={
				{
					"--sketch-light": SITE_ART.admin.light.imageSet,
					"--sketch-dark": SITE_ART.admin.dark.imageSet,
				} as CSSProperties
			}
			actions={<HeaderActions />}
		>
			<LoginBadge
				brandName="Ellie 管理后台"
				roleLabel="ADMIN"
				badgeId={`ID ${VERSION_DISPLAY}`}
				mark={
					<img
						src={ADMIN_LOGO.src}
						srcSet={ADMIN_LOGO.srcSet}
						sizes="48px"
						alt="Ellie"
						width={48}
						height={48}
						fetchPriority="high"
						className="size-12 object-contain"
					/>
				}
				title="管理控制台"
				subtitle="登录以管理论坛"
				error={errorMessage}
				status="安全认证"
			>
				<form action={signInWithGoogle} className="w-full">
					<GoogleSignInButton />
				</form>
				<p className="text-center text-basalt-xs text-basalt-muted-foreground">
					仅授权管理员可访问。
				</p>
			</LoginBadge>
		</LoginScreen>
	);
}

export default function LoginPage() {
	return (
		<Suspense
			fallback={
				<LoadingScreen
					label="加载中"
					mark={
						<img
							src={ADMIN_LOGO.src}
							srcSet={ADMIN_LOGO.srcSet}
							sizes="24px"
							alt="Ellie"
							width={24}
							height={24}
						/>
					}
				/>
			}
		>
			<LoginContent />
		</Suspense>
	);
}
