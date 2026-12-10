"use client";

import { formatNumber } from "@ellie/shared";
import { Badge, Button } from "@nocoo/basalt";
import Link from "next/link";
import type { ColumnDef } from "@/components/admin/admin-data-table";
import { IpLookupInline } from "@/components/admin/ip-lookup-inline";
import { UserAvatar } from "@/components/admin/user-avatar";
import { UserWriteGateBadges } from "@/components/admin/user-write-gate-badges";
import { userRoleVariant, userStatusVariant } from "@/viewmodels/admin/badges";
import { roleLabel, statusLabel, type User } from "@/viewmodels/admin/users";
import type { WritePermissionSettings } from "@/viewmodels/admin/write-permission";

export type UserColumnVariant = "full" | "compact";

export interface BuildUserColumnsOpts {
	variant: UserColumnVariant;
	onOpenDetail?: (userId: number) => void;
	/**
	 * Both writeGateSettings AND nowSeconds must be provided to render the
	 * 写权限 column; when either is missing the column is dropped defensively.
	 * The full variant relies on the main users page calling
	 * useWritePermissionSettings — the compact variant intentionally does
	 * not, so a page that wants writeGate must opt in explicitly.
	 */
	writeGateSettings?: WritePermissionSettings;
	nowSeconds?: number;
}

export function buildUserColumns(opts: BuildUserColumnsOpts): ColumnDef<User>[] {
	const { variant, onOpenDetail, writeGateSettings, nowSeconds } = opts;

	const userCell: ColumnDef<User> = {
		key: "user",
		header: "用户",
		cell: (row) => {
			const inner = (
				<>
					<UserAvatar username={row.username} avatarPath={row.avatarPath} size={24} />
					<span className="min-w-0">
						<span className="block max-w-36 truncate font-medium" title={row.username}>
							{row.username}
						</span>
						<span className="block text-[11px] text-basalt-muted-foreground">UID {row.id}</span>
					</span>
				</>
			);
			if (onOpenDetail) {
				return (
					<Button
						type="button"
						onClick={() => onOpenDetail(row.id)}
						className="h-auto justify-start p-0 text-left text-basalt-foreground"
						variant="link"
						size="sm"
					>
						{inner}
					</Button>
				);
			}
			return (
				<Link
					href={`/admin/users/${row.id}`}
					className="flex items-center gap-2 text-basalt-foreground hover:underline"
				>
					{inner}
				</Link>
			);
		},
	};

	const emailCell: ColumnDef<User> = {
		key: "email",
		header: "邮箱",
		cell: (row) => (
			<div className="flex flex-wrap items-center gap-1.5">
				<span className="max-w-48 truncate" title={row.email}>
					{row.email || "—"}
				</span>
				{row.status === 0 && !row.emailVerifiedAt && <Badge tone="danger">未验证</Badge>}
			</div>
		),
	};

	const roleCell: ColumnDef<User> = {
		key: "role",
		header: "角色",
		cell: (row) => <Badge tone={userRoleVariant(row.role)}>{roleLabel(row.role)}</Badge>,
	};

	const statusCell: ColumnDef<User> = {
		key: "status",
		header: "状态",
		cell: (row) => <Badge tone={userStatusVariant(row.status)}>{statusLabel(row.status)}</Badge>,
	};

	const writeGateCell: ColumnDef<User> | null =
		writeGateSettings && nowSeconds !== undefined
			? {
					key: "writeGate",
					header: "写权限",
					cell: (row) => (
						<UserWriteGateBadges user={row} settings={writeGateSettings} nowSeconds={nowSeconds} />
					),
				}
			: null;

	const threadsCell: ColumnDef<User> = {
		key: "threads",
		header: "主题",
		// `?? 0` mirrors the defensive fallback in thread-columns —
		// sparse payloads from list endpoints (e.g. incremental views
		// that don't join counters) would otherwise crash formatNumber.
		cell: (row) => formatNumber(row.threads ?? 0),
		className: "text-right tabular-nums",
	};

	const postsCell: ColumnDef<User> = {
		key: "posts",
		header: "帖子",
		cell: (row) => formatNumber(row.posts ?? 0),
		className: "text-right tabular-nums",
	};

	const registeredCell: ColumnDef<User> = {
		key: "registered",
		header: variant === "full" ? "注册 / 最后登录" : "注册时间",
		cell: (row) => (
			<div className="text-xs tabular-nums">
				<div>{new Date(row.regDate * 1000).toLocaleDateString()}</div>
				{variant === "full" && (
					<div className="mt-0.5 text-basalt-muted-foreground">
						{row.lastLogin ? new Date(row.lastLogin * 1000).toLocaleDateString() : "尚未登录"}
					</div>
				)}
			</div>
		),
	};

	const regIpCell: ColumnDef<User> = {
		key: "regIp",
		header: "注册 IP",
		cell: (row) => (
			<div className="flex items-center gap-1">
				<span className="font-mono text-sm">{row.regIp || "—"}</span>
				{row.regIp && <IpLookupInline ip={row.regIp} />}
			</div>
		),
	};

	if (variant === "full") {
		return [
			userCell,
			emailCell,
			roleCell,
			statusCell,
			...(writeGateCell ? [writeGateCell] : []),
			threadsCell,
			postsCell,
			{
				key: "credits",
				header: "积分 / 金币",
				className: "text-right tabular-nums",
				cell: (row) => (
					<div>
						<div>{formatNumber(row.credits ?? 0)}</div>
						<div className="text-xs text-basalt-muted-foreground">
							{formatNumber(row.coins ?? 0)} 金币
						</div>
					</div>
				),
			},
			registeredCell,
		];
	}
	return [userCell, emailCell, roleCell, registeredCell, regIpCell];
}
