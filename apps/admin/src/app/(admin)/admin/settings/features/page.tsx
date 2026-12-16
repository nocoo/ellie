import { PageHeader } from "@nocoo/basalt/components/page-header";
import type { Metadata } from "next";
import { AdminInlineMessage } from "@/components/admin/admin-inline-message";
import { FeatureSettingsForm } from "@/components/admin/settings-form";
import { fetchSettingsDetailed } from "@/viewmodels/admin/settings.server";

export const metadata: Metadata = { title: "功能设置" };

export default async function FeatureSettingsPage() {
	let settings = null;
	let error: string | null = null;

	try {
		settings = await fetchSettingsDetailed("features.");
	} catch (e) {
		error = e instanceof Error ? e.message : "设置数据加载失败";
	}

	if (settings) return <FeatureSettingsForm initialSettings={settings} />;

	return (
		<div className="space-y-6 md:space-y-8">
			<PageHeader
				title="功能设置"
				description="控制站点功能开关和访问限制，更改将在保存后立即生效"
			/>

			{error && <AdminInlineMessage variant="error" text={error} />}
		</div>
	);
}
