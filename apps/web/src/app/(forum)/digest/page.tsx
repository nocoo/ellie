// Ref: 04f §10 — Digest page: hero + tabs filter + card list + pagination

import { getThreadBadges } from "@ellie/types";
import { LayerCard } from "@nocoo/basalt/components/layer-card";
import type { Metadata } from "next";
import Link from "next/link";
import { DigestCard } from "@/components/forum/digest-card";
import { DigestFiltersClient } from "@/components/forum/digest-filters";
import { DigestHero } from "@/components/forum/digest-hero";
import { DigestIcon } from "@/components/forum/digest-icon";
import { KeysetPagination } from "@/components/forum/keyset-pagination";
import { ThreadListHeader } from "@/components/forum/thread-list-header";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { cn } from "@/lib/utils";
import { type DigestData, loadDigestList } from "@/viewmodels/forum/digest.server";
import { fetchPublicSettings, getStr } from "@/viewmodels/forum/settings.server";

export const metadata: Metadata = { title: "精华帖" };

/** Filter tab link component mimicking shadcn tabs visual style */
function FilterTab({
	href,
	active,
	children,
}: {
	href: string;
	active: boolean;
	children: React.ReactNode;
}) {
	return (
		<Link
			prefetch={false}
			href={href}
			aria-current={active ? "page" : undefined}
			className={cn(
				"relative inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors",
				"hover:text-basalt-foreground",
				active ? "bg-basalt-primary/10 text-basalt-primary" : "text-basalt-muted-foreground",
			)}
		>
			{children}
		</Link>
	);
}

interface DigestPageProps {
	searchParams: Promise<{
		cursor?: string;
		direction?: string;
		level?: string;
		year?: string;
		forum?: string;
	}>;
}

export default async function DigestPage({ searchParams }: DigestPageProps) {
	const sp = await searchParams;
	const settings = await fetchPublicSettings();
	const homeLabel = getStr(settings, "general.site.home_label", "同济网论坛");

	// Parse level filter (0 = all, 1/2/3 = specific level)
	const level = sp.level ? Number.parseInt(sp.level, 10) : 0;
	const validLevel = level >= 1 && level <= 3 ? level : undefined;

	// Parse year filter
	const year = sp.year ? Number.parseInt(sp.year, 10) : undefined;
	const validYear = year && !Number.isNaN(year) ? year : undefined;

	// Parse forum filter
	const forumId = sp.forum ? Number.parseInt(sp.forum, 10) : undefined;
	const validForumId = forumId && !Number.isNaN(forumId) ? forumId : undefined;

	let data: DigestData;
	let error: string | null = null;

	try {
		data = await loadDigestList({
			cursor: sp.cursor,
			direction: sp.direction === "backward" ? "backward" : "forward",
			level: validLevel,
			year: validYear,
			forumId: validForumId,
		});
	} catch (e) {
		error = e instanceof Error ? e.message : "加载失败";
		data = null as unknown as DigestData;
	}

	if (error || !data) {
		return (
			<LayerCard padding="none">
				<div className="text-center py-4">
					<p className="text-sm text-basalt-destructive">{error ?? "加载出错"}</p>
					<Link
						prefetch={false}
						href="/"
						className="mt-4 inline-block text-sm text-basalt-primary hover:underline"
					>
						返回首页
					</Link>
				</div>
			</LayerCard>
		);
	}

	const breadcrumbs = [
		{ label: homeLabel, href: "/" },
		{ label: "精华帖", href: "/digest" },
	];

	// Build pagination URLs with all filters preserved
	const buildUrl = (cursor: string, direction?: string) => {
		const params = new URLSearchParams();
		params.set("cursor", cursor);
		if (direction) params.set("direction", direction);
		if (validLevel) params.set("level", String(validLevel));
		if (validYear) params.set("year", String(validYear));
		if (validForumId) params.set("forum", String(validForumId));
		return `/digest?${params.toString()}`;
	};

	// Build level tab URLs with year/forum preserved
	const buildLevelUrl = (lvl?: number) => {
		const params = new URLSearchParams();
		if (lvl) params.set("level", String(lvl));
		if (validYear) params.set("year", String(validYear));
		if (validForumId) params.set("forum", String(validForumId));
		const qs = params.toString();
		return qs ? `/digest?${qs}` : "/digest";
	};

	// Find current forum name for display
	const currentForumName = validForumId
		? data.filters.forums.find((f) => f.id === validForumId)?.name
		: undefined;

	return (
		<div className="space-y-4">
			<div className="py-2">
				<Breadcrumbs items={breadcrumbs} />
			</div>

			{/* Hero section */}
			<DigestHero stats={data.stats} />

			{/* Tabs filter + thread list */}
			<LayerCard padding="none">
				<div className="flex flex-row items-center gap-2 border-b">
					<DigestIcon level={1} />
					<h2 className="text-base flex-1">精华帖列表</h2>
				</div>

				<div className="pt-3">
					{/* Filter tabs (server-rendered links) */}
					<div className="flex items-center gap-1 mb-4 overflow-x-auto rounded-xl bg-basalt-muted/50 p-1">
						<FilterTab href={buildLevelUrl()} active={!validLevel}>
							全部 ({data.stats.total})
						</FilterTab>
						<FilterTab href={buildLevelUrl(1)} active={validLevel === 1}>
							<DigestIcon level={1} /> ({data.stats.level1})
						</FilterTab>
						<FilterTab href={buildLevelUrl(2)} active={validLevel === 2}>
							<DigestIcon level={2} /> ({data.stats.level2})
						</FilterTab>
						<FilterTab href={buildLevelUrl(3)} active={validLevel === 3}>
							<DigestIcon level={3} /> ({data.stats.level3})
						</FilterTab>
					</div>

					{/* Year and Forum filters */}
					<DigestFiltersClient
						years={data.filters.years}
						forums={data.filters.forums}
						currentYear={validYear}
						currentForumId={validForumId}
						currentForumName={currentForumName}
						currentLevel={validLevel}
					/>

					{/* Thread list */}
					{data.results.items.length === 0 ? (
						<div className="py-8 text-center text-sm text-basalt-muted-foreground">暂无精华帖</div>
					) : (
						<div>
							<ThreadListHeader />
							{data.results.items.map((thread) => {
								const badges = getThreadBadges(thread);
								return <DigestCard key={thread.id} thread={thread} badges={badges} />;
							})}
						</div>
					)}

					<KeysetPagination
						total={data.results.total}
						totalLabel="条精华"
						prevHref={
							data.results.prevCursor ? buildUrl(data.results.prevCursor, "backward") : null
						}
						nextHref={data.results.nextCursor ? buildUrl(data.results.nextCursor) : null}
						className="mt-4 flex items-center justify-between py-2"
					/>
				</div>
			</LayerCard>
		</div>
	);
}
