"use client";

import { formatDate } from "@ellie/shared";
import { contentToText } from "@ellie/shared/content";
import Link from "next/link";
import type { ColumnDef } from "@/components/admin/admin-data-table";
import type { Post } from "@/viewmodels/admin/posts";

export type PostColumnVariant = "default";

export interface BuildPostColumnsOpts {
	variant?: PostColumnVariant;
}

export function buildPostColumns(_opts: BuildPostColumnsOpts = {}): ColumnDef<Post>[] {
	return [
		{
			key: "content",
			header: "内容",
			cell: (row) => (
				<div className="min-w-56 max-w-xl whitespace-normal">
					<span className="line-clamp-2 text-sm">{contentToText(row.content).slice(0, 120)}</span>
					<span className="text-basalt-xs text-basalt-muted-foreground">
						#{row.id} · {row.isFirst ? "主题首帖" : `第 ${row.position} 楼`}
					</span>
				</div>
			),
		},
		{
			key: "author",
			header: "作者",
			cell: (row) => (
				<Link
					href={`/admin/users/${row.authorId}`}
					className="text-sm text-basalt-primary hover:underline whitespace-nowrap"
				>
					{row.authorName}
				</Link>
			),
		},
		{
			key: "thread",
			header: "所在主题",
			cell: (row) => (
				<Link
					href={`/admin/threads/${row.threadId}`}
					className="text-sm text-basalt-primary hover:underline whitespace-nowrap"
				>
					#{row.threadId}
				</Link>
			),
		},
		{
			key: "createdAt",
			header: "创建时间",
			cell: (row) => formatDate(row.createdAt),
		},
	];
}
