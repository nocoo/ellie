// components/forum/post-sidebar.tsx — Desktop author profile sidebar for thread posts

import type { User } from "@ellie/types";
import Link from "next/link";
import { FALLBACK_URL, getAvatarUrl } from "@/lib/avatar";
import { formatDate } from "@/viewmodels/forum/thread-detail";
import { formatCheckinDays, formatCheckinLevel } from "@/viewmodels/forum/user-profile";
import { formatCompactNumber, formatNumber } from "@/viewmodels/shared/formatting";
import { PostSidebarMessageButton } from "./post-sidebar-message-button";
import { UserAvatar } from "./user-avatar";
import { UserPopover } from "./user-popover";

interface PostSidebarProps {
	author: User | null;
	avatarPath: string;
	/** Current viewer's role for popover permission checks */
	viewerRole?: number;
	/** Current viewer's user ID */
	viewerUserId?: number | null;
	/**
	 * True when the post was originally posted anonymously (Discuz convention,
	 * mig 0047). Renders "匿名" with no profile link instead of the
	 * "未知用户" fallback used for genuinely missing users.
	 */
	isAnonymous?: boolean;
}

const SIDEBAR_SHELL_CLASS =
	"w-[188px] shrink-0 bg-forum-sidebar-bg/70 border-r border-basalt-border px-4 py-4 flex flex-col items-center";

function SidebarStatCell({ label, value }: { label: string; value: number }) {
	const exact = formatNumber(value);
	return (
		<div className="px-1 space-y-0.5" title={`${label} ${exact}`}>
			<div className="truncate text-xs font-semibold leading-4 text-basalt-foreground tabular-nums">
				{formatCompactNumber(value)}
			</div>
			<div className="text-[11px] leading-4 text-basalt-muted-foreground">{label}</div>
		</div>
	);
}

export function PostSidebar({
	author,
	avatarPath,
	viewerRole = 0,
	viewerUserId = null,
	isAnonymous = false,
}: PostSidebarProps) {
	if (isAnonymous) {
		return (
			<div className={SIDEBAR_SHELL_CLASS} data-testid="post-sidebar">
				<span
					className="text-sm font-semibold leading-5 text-basalt-muted-foreground"
					data-testid="post-sidebar-author"
				>
					匿名
				</span>
				<div className="mt-2.5 overflow-hidden rounded-xl border border-basalt-border/80 bg-basalt-card p-1 shadow-xs">
					<img src={FALLBACK_URL} alt="匿名" className="block size-20 rounded-lg object-cover" />
				</div>
			</div>
		);
	}

	const checkinLevel = author ? formatCheckinLevel(author.checkin) : null;
	const checkinDays = author ? formatCheckinDays(author.checkin?.totalDays) : null;
	const hasIdentity = Boolean(
		author &&
			(checkinLevel || checkinDays || author.campus || author.groupTitle || author.customTitle),
	);

	return (
		<div className={SIDEBAR_SHELL_CLASS} data-testid="post-sidebar">
			{author ? (
				<UserPopover
					userId={author.id}
					viewerRole={viewerRole}
					viewerUserId={viewerUserId}
					align="start"
					triggerClassName="min-w-0 max-w-full"
				>
					<span
						className="block max-w-full truncate text-sm font-semibold leading-5 text-forum-link hover:underline cursor-pointer"
						data-testid="post-sidebar-author"
					>
						{author.username}
					</span>
				</UserPopover>
			) : (
				<span
					className="text-sm font-medium leading-5 text-basalt-muted-foreground"
					data-testid="post-sidebar-author"
				>
					未知用户
				</span>
			)}

			{author ? (
				<UserPopover
					userId={author.id}
					viewerRole={viewerRole}
					viewerUserId={viewerUserId}
					align="start"
					triggerClassName="min-w-0 max-w-full"
				>
					<div className="mt-2.5 overflow-hidden rounded-xl border border-basalt-border/80 bg-basalt-card p-1 shadow-xs cursor-pointer">
						<UserAvatar
							src={getAvatarUrl(avatarPath)}
							alt={author.username}
							className="block size-20 rounded-lg object-cover"
						/>
					</div>
				</UserPopover>
			) : (
				<div className="mt-2.5 overflow-hidden rounded-xl border border-basalt-border/80 bg-basalt-card p-1 shadow-xs">
					<UserAvatar
						src={getAvatarUrl(avatarPath)}
						alt="默认头像"
						className="block size-20 rounded-lg object-cover"
					/>
				</div>
			)}

			{author && hasIdentity && (
				<div className="mt-3 w-full text-center space-y-1">
					{author.groupTitle && (
						<div
							className="truncate text-xs font-medium leading-4"
							style={author.groupColor ? { color: author.groupColor } : undefined}
							title={author.groupTitle}
						>
							{author.groupTitle}
						</div>
					)}
					{checkinLevel && (
						<div
							className="truncate text-xs font-medium leading-4 text-forum-link"
							title={checkinLevel}
						>
							{checkinLevel}
						</div>
					)}
					{checkinDays && (
						<div
							className="truncate text-[11px] leading-4 text-basalt-muted-foreground"
							title={checkinDays}
							data-testid="post-sidebar-checkin-days"
						>
							{checkinDays}
						</div>
					)}
					{author.campus && (
						<div
							className="truncate text-[11px] leading-4 text-basalt-muted-foreground"
							title={author.campus}
						>
							{author.campus}
						</div>
					)}
					{author.customTitle && (
						<div
							className="truncate text-[11px] italic leading-4 text-basalt-muted-foreground"
							title={author.customTitle}
						>
							{author.customTitle}
						</div>
					)}
				</div>
			)}

			{author && (
				<div
					className="mt-3.5 grid w-full grid-cols-3 divide-x divide-basalt-border/60 border-y border-basalt-border/60 py-2 text-center"
					data-testid="post-sidebar-stats"
				>
					<SidebarStatCell label="主题" value={author.threads} />
					<SidebarStatCell label="回复" value={author.posts} />
					<SidebarStatCell label="积分" value={author.credits} />
				</div>
			)}

			{author && (
				<dl className="mt-3 w-full space-y-1.5 text-[11px] leading-4 text-basalt-muted-foreground">
					<div className="flex items-center justify-between gap-2">
						<dt className="shrink-0">UID</dt>
						<dd className="min-w-0 truncate tabular-nums">
							<Link
								href={`/users/${author.id}`}
								prefetch={false}
								className="text-forum-link hover:underline"
							>
								{author.id}
							</Link>
						</dd>
					</div>

					<div className="flex items-center justify-between gap-2">
						<dt className="shrink-0">同钱</dt>
						<dd className="min-w-0 truncate text-basalt-foreground/85 tabular-nums">
							{formatNumber(author.coins ?? 0)}
						</dd>
					</div>

					<div className="flex items-center justify-between gap-2">
						<dt className="shrink-0">注册</dt>
						<dd className="min-w-0 truncate text-basalt-foreground/85 tabular-nums">
							{formatDate(author.regDate)}
						</dd>
					</div>

					{author.digestPosts > 0 && (
						<div className="flex items-center justify-between gap-2">
							<dt className="shrink-0">精华</dt>
							<dd className="min-w-0 truncate text-basalt-foreground/85 tabular-nums">
								{formatNumber(author.digestPosts)}
							</dd>
						</div>
					)}
				</dl>
			)}

			{author && (
				<div className="mt-3.5 w-full border-t border-basalt-border/50 pt-3">
					<PostSidebarMessageButton userId={author.id} username={author.username} />
				</div>
			)}
		</div>
	);
}
