import { formatNumber, generatePageNumbers } from "@ellie/shared";
import { Button } from "@nocoo/basalt/components/button";
import { ChevronLeft, ChevronRight } from "@nocoo/basalt/icons";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { JumpToPage } from "./jump-to-page";

export interface PagePaginationProps {
	page: number;
	pages: number;
	total?: number;
	basePath: string;
	totalLabel?: string;
	showTotal?: boolean;
	/** Use compact (~7-slot) page window instead of wide Discuz window. Default: false. */
	compact?: boolean;
	extraParams?: Record<string, string>;
	className?: string;
}

export function PagePagination({
	page,
	pages,
	total,
	basePath,
	totalLabel = "条",
	showTotal = false,
	compact = false,
	extraParams,
	className,
}: PagePaginationProps) {
	if (pages <= 1) return null;

	const items = compact
		? generatePageNumbers(page, pages, page <= 3 ? 3 : 1, page >= pages - 2 ? 3 : 1, 1)
		: generatePageNumbers(page, pages);

	function href(p: number): string {
		const path = p > 1 ? `${basePath}/${p}` : basePath;
		if (!extraParams) return path;
		const params = new URLSearchParams();
		for (const [k, v] of Object.entries(extraParams)) params.set(k, v);
		const qs = params.toString();
		return qs ? `${path}?${qs}` : path;
	}

	return (
		<nav
			aria-label="分页导航"
			className={cn("flex flex-wrap items-center gap-2", className)}
			data-testid="page-pagination"
		>
			<div className="flex flex-wrap items-center gap-1">
				{page > 1 ? (
					<Button asChild variant="outline" size="icon-sm">
						<Link href={href(page - 1)} prefetch={false} aria-label="上一页">
							<ChevronLeft className="size-4" aria-hidden="true" />
						</Link>
					</Button>
				) : (
					<Button type="button" variant="outline" size="icon-sm" disabled aria-label="上一页">
						<ChevronLeft className="size-4" aria-hidden="true" />
					</Button>
				)}

				{items.map((item, i) =>
					item === "ellipsis" ? (
						<span
							key={`ellipsis-${items[i - 1]}`}
							className="px-1 text-xs text-basalt-muted-foreground select-none"
						>
							…
						</span>
					) : item === page ? (
						<span
							key={item}
							aria-current="page"
							data-testid="pagination-current-page"
							className="inline-flex h-7 min-w-7 items-center justify-center rounded-basalt-sm bg-basalt-primary px-2 text-xs font-semibold text-basalt-primary-foreground shadow-basalt-solid tabular-nums"
						>
							{item}
						</span>
					) : (
						<Button key={item} asChild variant="outline" size="sm" className="min-w-7 tabular-nums">
							<Link href={href(item)} prefetch={false}>
								{item}
							</Link>
						</Button>
					),
				)}

				{page < pages ? (
					<Button asChild variant="outline" size="icon-sm">
						<Link href={href(page + 1)} prefetch={false} aria-label="下一页">
							<ChevronRight className="size-4" aria-hidden="true" />
						</Link>
					</Button>
				) : (
					<Button type="button" variant="outline" size="icon-sm" disabled aria-label="下一页">
						<ChevronRight className="size-4" aria-hidden="true" />
					</Button>
				)}
			</div>

			<div className="flex items-center gap-2">
				{showTotal && total !== undefined && (
					<span className="text-xs text-basalt-muted-foreground tabular-nums">
						共 {formatNumber(total)} {totalLabel}
					</span>
				)}
				<JumpToPage page={page} pages={pages} basePath={basePath} extraParams={extraParams} />
			</div>
		</nav>
	);
}
