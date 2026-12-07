"use client";

import { LayerCard } from "@nocoo/basalt/components/layer-card";
import { Eye, MessageSquare, MessagesSquare } from "@nocoo/basalt/icons";
import Link from "next/link";
import type { ReactNode } from "react";
import type { HomeShowcaseItemViewModel } from "@/viewmodels/forum/home-showcase";
import { DigestIcon } from "./digest-icon";
import { UserTimeMeta } from "./user-time-meta";

const HOME_SHOWCASE_LIMIT = 5;

export function HomeShowcaseItem({ item }: { item: HomeShowcaseItemViewModel }) {
	return (
		<div className="space-y-1 py-2.5" data-testid="home-showcase-item">
			<div className="flex items-center gap-2 leading-5">
				{item.digest > 0 ? (
					<DigestIcon level={item.digest} />
				) : (
					<span className="inline-flex shrink-0 rounded bg-basalt-primary/10 px-1 py-0.5 text-basalt-primary">
						<MessagesSquare className="size-3" aria-hidden="true" />
					</span>
				)}
				<Link
					href={`/threads/${item.id}`}
					prefetch={false}
					className="min-w-0 flex-1 truncate text-sm leading-5 text-basalt-foreground transition-colors hover:text-basalt-primary"
				>
					{item.subject}
				</Link>
				<span className="flex shrink-0 items-center gap-3 text-xs text-basalt-muted-foreground tabular-nums">
					<span className="inline-flex items-center gap-1" title="回复">
						<MessageSquare className="size-3" aria-hidden="true" />
						<span className="sr-only">回复 </span>
						{item.replies}
					</span>
					{item.views !== undefined && (
						<span className="inline-flex items-center gap-1" title="阅读量">
							<Eye className="size-3" aria-hidden="true" />
							<span className="sr-only">阅读量 </span>
							{item.views}
						</span>
					)}
				</span>
			</div>
			<div className="flex items-center gap-2 text-xs leading-4 text-basalt-muted-foreground">
				<Link
					href={`/forums/${item.forumId}`}
					prefetch={false}
					className="min-w-0 flex-1 truncate transition-colors hover:text-basalt-primary"
				>
					{item.forumName}
				</Link>
				<UserTimeMeta
					userId={item.userId}
					userName={item.userName}
					avatarPath={item.avatarPath}
					timestamp={item.at}
					interaction="link"
					nameMaxWidthClass="max-w-28 sm:max-w-36"
					className="shrink-0"
				/>
			</div>
		</div>
	);
}

export function HomeShowcase({
	title,
	icon,
	action,
	emptyText,
	items,
}: {
	title: string;
	icon: ReactNode;
	action: ReactNode;
	emptyText: string;
	items: HomeShowcaseItemViewModel[];
}) {
	return (
		<LayerCard padding="none" className="min-w-0">
			<LayerCard.Header className="flex flex-row items-center justify-between min-h-7">
				<div className="flex items-center gap-2">
					{icon}
					<h2 className="text-base">{title}</h2>
				</div>
				{action}
			</LayerCard.Header>
			<LayerCard.Body>
				<section aria-label={title}>
					{items.length === 0 ? (
						<p className="py-4 text-center text-sm text-basalt-muted-foreground">{emptyText}</p>
					) : (
						<div className="divide-y divide-basalt-border/50">
							{items.slice(0, HOME_SHOWCASE_LIMIT).map((item) => (
								<HomeShowcaseItem key={item.id} item={item} />
							))}
						</div>
					)}
				</section>
			</LayerCard.Body>
		</LayerCard>
	);
}
