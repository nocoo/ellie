"use client";

import { Checkbox } from "@nocoo/basalt";
import { Empty } from "@nocoo/basalt/components/empty";
import { Loader } from "@nocoo/basalt/components/loader";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@nocoo/basalt/components/table";
import { useCallback, useMemo } from "react";
import { twMerge } from "tailwind-merge";

export interface ColumnDef<T> {
	key: string;
	header: string;
	cell: (row: T) => React.ReactNode;
	className?: string;
}

export interface AdminDataTableProps<T> {
	columns: ColumnDef<T>[];
	data: T[];
	getRowId: (row: T) => string | number;
	selectedIds?: Set<string | number>;
	onSelectionChange?: (ids: Set<string | number>) => void;
	selectable?: boolean;
	loading?: boolean;
	emptyMessage?: string;
	label?: string;
}

export function AdminDataTable<T>({
	columns,
	data,
	getRowId,
	selectedIds = new Set(),
	onSelectionChange,
	selectable = false,
	loading = false,
	emptyMessage = "暂无数据",
	label = "数据列表",
}: AdminDataTableProps<T>) {
	const allIds = useMemo(() => data.map(getRowId), [data, getRowId]);

	const allSelected = allIds.length > 0 && allIds.every((id) => selectedIds.has(id));
	const someSelected = !allSelected && allIds.some((id) => selectedIds.has(id));

	const toggleAll = useCallback(() => {
		if (!onSelectionChange) return;
		if (allSelected) {
			onSelectionChange(new Set());
		} else {
			onSelectionChange(new Set(allIds));
		}
	}, [allSelected, allIds, onSelectionChange]);

	const toggleRow = useCallback(
		(id: string | number) => {
			if (!onSelectionChange) return;
			const next = new Set(selectedIds);
			if (next.has(id)) {
				next.delete(id);
			} else {
				next.add(id);
			}
			onSelectionChange(next);
		},
		[selectedIds, onSelectionChange],
	);

	if (loading) {
		return (
			<div role="status" className="flex items-center justify-center gap-2 py-12">
				<Loader size={16} showLabel={false} showElapsed={false} />
				<p className="text-sm text-basalt-muted-foreground">加载中...</p>
			</div>
		);
	}

	if (data.length === 0) {
		return <Empty title={emptyMessage} className="py-12" />;
	}

	return (
		<section
			className="min-w-0 overflow-x-auto rounded-basalt-inherit focus-visible:outline-2 focus-visible:outline-basalt-ring"
			aria-label={`${label}滚动区域`}
			// biome-ignore lint/a11y/noNoninteractiveTabindex: this scroll region needs keyboard access
			tabIndex={0}
		>
			<Table aria-label={label} className="whitespace-nowrap">
				<TableHeader className="bg-basalt-secondary">
					<TableRow className="hover:bg-transparent">
						{selectable && (
							<TableHead className="w-10 px-3 py-2">
								<Checkbox
									checked={someSelected ? "indeterminate" : allSelected}
									onCheckedChange={toggleAll}
									aria-label="全选"
								/>
							</TableHead>
						)}
						{columns.map((col) => (
							<TableHead key={col.key} scope="col" className={twMerge("px-3 py-2", col.className)}>
								{col.header}
							</TableHead>
						))}
					</TableRow>
				</TableHeader>
				<TableBody>
					{data.map((row) => {
						const id = getRowId(row);
						const isSelected = selectedIds.has(id);
						return (
							<TableRow key={id} data-selected={selectable && isSelected ? "" : undefined}>
								{selectable && (
									<TableCell className="px-3 py-2 align-middle">
										<Checkbox
											checked={isSelected}
											onCheckedChange={() => toggleRow(id)}
											aria-label={`选择行 ${id}`}
										/>
									</TableCell>
								)}
								{columns.map((col) => (
									<TableCell
										key={col.key}
										className={twMerge("px-3 py-2 align-middle", col.className)}
									>
										{col.cell(row)}
									</TableCell>
								))}
							</TableRow>
						);
					})}
				</TableBody>
			</Table>
		</section>
	);
}
