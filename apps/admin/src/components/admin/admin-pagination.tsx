"use client";

import { formatNumber } from "@ellie/shared";
import { TablePager } from "@nocoo/basalt";

export interface PaginationInfo {
	page: number;
	pages: number;
	total: number;
	limit: number;
}

export interface AdminPaginationProps {
	pagination: PaginationInfo;
	onPageChange: (page: number) => void;
}

export function AdminPagination({ pagination, onPageChange }: AdminPaginationProps) {
	const { page, total, limit } = pagination;
	return (
		<TablePager
			page={page}
			pageSize={limit}
			totalCount={total}
			onPageChange={onPageChange}
			className="border-t border-basalt-border/60 px-3 py-2.5"
			formatRange={({ start, end, totalCount }) =>
				totalCount === 0 ? "0 / 共 0 条" : `${start}–${end} / 共 ${formatNumber(totalCount)} 条`
			}
		/>
	);
}
