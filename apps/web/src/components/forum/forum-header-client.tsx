"use client";

import { formatNumber } from "@ellie/shared";
import type { Forum } from "@ellie/types";
import { Button } from "@nocoo/basalt/components/button";
import { Award, Hash, Megaphone, PenLine } from "@nocoo/basalt/icons";
import Link from "next/link";
import { useState } from "react";
import { AnnouncementCard } from "@/components/forum/announcement-card";
import { AnnouncementEditDialog } from "@/components/forum/announcement-edit-dialog";
import { NewThreadDialog } from "@/components/forum/new-thread-dialog";
import { SafeHtml } from "@/components/forum/safe-html";
import type { ForumThreadTypesPublic } from "@/viewmodels/forum/thread-types";
import { writeGatePreflight } from "@/viewmodels/forum/write-gate";
import { ForumPageHeader } from "./forum-page-header";

interface ForumHeaderClientProps {
	forum: Forum;
	isGroup: boolean;
	selfEmailVerifiedAt: number | null;
	threadTypes?: ForumThreadTypesPublic | null;
	canEditAnnouncement?: boolean;
}

export function ForumHeaderClient({
	forum,
	isGroup,
	selfEmailVerifiedAt,
	threadTypes = null,
	canEditAnnouncement = false,
}: ForumHeaderClientProps) {
	const [dialogOpen, setDialogOpen] = useState(false);
	const [announcementDialogOpen, setAnnouncementDialogOpen] = useState(false);

	const handleNewThreadClick = async () => {
		if (await writeGatePreflight(selfEmailVerifiedAt, "thread")) return;
		setDialogOpen(true);
	};

	return (
		<>
			<ForumPageHeader
				icon={<Hash />}
				title={forum.name}
				description={
					forum.description ? (
						<SafeHtml html={forum.description} />
					) : (
						"浏览最新讨论，分享你的想法与见闻。"
					)
				}
				actions={
					<>
						{canEditAnnouncement && !forum.announcement && (
							<Button variant="outline" onClick={() => setAnnouncementDialogOpen(true)}>
								<Megaphone className="size-4" aria-hidden="true" />
								添加公告
							</Button>
						)}
						{!isGroup && (
							<Button onClick={handleNewThreadClick}>
								<PenLine className="size-4" aria-hidden="true" />
								发表新帖
							</Button>
						)}
					</>
				}
			>
				{!isGroup && (
					<div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-basalt-muted-foreground tabular-nums">
						<span>
							主题{" "}
							<strong className="ml-1 text-base font-semibold text-basalt-foreground">
								{formatNumber(forum.threads)}
							</strong>
						</span>
						<span>
							帖子{" "}
							<strong className="ml-1 text-base font-semibold text-basalt-foreground">
								{formatNumber(forum.posts)}
							</strong>
						</span>
						<span>
							今日主题{" "}
							<strong className="ml-1 text-base font-semibold text-basalt-primary">
								{formatNumber(forum.todayThreads)}
							</strong>
						</span>
						<Link
							prefetch={false}
							href="/digest"
							className="ml-auto inline-flex items-center gap-1.5 text-basalt-primary hover:underline"
						>
							<Award className="size-4" aria-hidden="true" />
							精华帖
						</Link>
					</div>
				)}
				<AnnouncementCard
					forumId={forum.id}
					forumName={forum.name}
					announcement={forum.announcement}
					canEdit={canEditAnnouncement}
				/>
			</ForumPageHeader>

			<NewThreadDialog
				open={dialogOpen}
				onOpenChange={setDialogOpen}
				forumId={forum.id}
				forumName={forum.name}
				threadTypes={threadTypes}
			/>

			{/* Announcement edit dialog for the empty-state entry. The
			    populated card embeds its own dialog instance so the two
			    don't share state. */}
			{canEditAnnouncement && !forum.announcement && (
				<AnnouncementEditDialog
					open={announcementDialogOpen}
					onOpenChange={setAnnouncementDialogOpen}
					forumId={forum.id}
					forumName={forum.name}
					initialAnnouncement=""
				/>
			)}
		</>
	);
}
