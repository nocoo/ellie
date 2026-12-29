import { Button } from "@nocoo/basalt/components/button";
import { AlertCircle } from "@nocoo/basalt/icons";
import Link from "next/link";

interface CredentialsOnlyNoticeProps {
	feature: string;
}

export function CredentialsOnlyNotice({ feature }: CredentialsOnlyNoticeProps) {
	return (
		<div className="flex min-h-100 flex-col items-center justify-center px-4 py-12">
			<div className="mx-auto max-w-md text-center">
				<AlertCircle className="mx-auto h-12 w-12 text-basalt-muted-foreground mb-4" />
				<h2 className="text-lg font-semibold text-basalt-foreground mb-2">需要论坛账号</h2>
				<p className="text-sm text-basalt-muted-foreground mb-6">
					{feature}功能仅对论坛账号用户开放。您当前使用的是 Google 账号登录，无法使用此功能。
				</p>
				<div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
					<Button asChild variant="outline">
						<Link prefetch={false} href="/">
							返回首页
						</Link>
					</Button>
					<Button asChild>
						<Link prefetch={false} href="/login">
							使用论坛账号登录
						</Link>
					</Button>
				</div>
			</div>
		</div>
	);
}
