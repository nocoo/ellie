// components/forum/page-pagination.tsx — Unified h-8 page-number pagination
// Server-renderable Link-based page buttons + client JumpToPage Popover island.

import { ChevronLeft, ChevronRight } from "@nocoo/basalt/icons";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/viewmodels/shared/formatting";
import { generatePageNumbers } from "@/viewmodels/shared/pagination";
import { JumpToPage } from "./jump-to-page";

export interface PagePaginationProps {
	page: number;
	pages: number;
	total?: number;
	basePath: string;
	/** Unit label appended after the total count, e.g. "个主题" → "共 1,234 个主题" */
	totalLabel?: string;
	/** Show compact total count summary beside JumpToPage (used on forum thread list). Default: false. */
	showTotal?: boolean;
	/** Use compact (~7-slot) page window instead of wide Discuz window. Default: false. */
	compact?: boolean;
	/** Extra query params to append to pagination links (e.g. returnTo, typeId). */
	extraParams?: Record<string, string>;
	className?: string;
}

const PAGE_BTN_BASE =
	"inline-flex h-8 min-w-8 items-center justify-center rounded-lg border border-basalt-border bg-basalt-card px-2 text-xs font-medium text-basalt-foreground tabular-nums transition-colors hover:bg-basalt-accent/60 hover:text-basalt-primary";

const ICON_BTN_BASE =
	"inline-flex size-8 items-center justify-center rounded-lg border border-basalt-border bg-basalt-card text-basalt-foreground transition-colors hover:bg-basalt-accent/60 hover:text-basalt-primary";

const ICON_BTN_DISABLED =
	"inline-flex size-8 items-center justify-center rounded-lg border border-basalt-border bg-basalt-card/60 text-basalt-muted-foreground/40 cursor-not-allowed";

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
					<Link
						href={href(page - 1)}
						prefetch={false}
						aria-label="上一页"
						className={ICON_BTN_BASE}
					>
						<ChevronLeft className="size-4" aria-hidden="true" />
					</Link>
				) : (
					<button type="button" disabled aria-label="上一页" className={ICON_BTN_DISABLED}>
						<ChevronLeft className="size-4" aria-hidden="true" />
					</button>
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
							className="inline-flex h-8 min-w-8 items-center justify-center rounded-lg bg-basalt-primary px-2.5 text-xs font-semibold text-basalt-primary-foreground shadow-xs tabular-nums"
						>
							{item}
						</span>
					) : (
						<Link key={item} href={href(item)} prefetch={false} className={PAGE_BTN_BASE}>
							{item}
						</Link>
					),
				)}

				{page < pages ? (
					<Link
						href={href(page + 1)}
						prefetch={false}
						aria-label="下一页"
						className={ICON_BTN_BASE}
					>
						<ChevronRight className="size-4" aria-hidden="true" />
					</Link>
				) : (
					<button type="button" disabled aria-label="下一页" className={ICON_BTN_DISABLED}>
						<ChevronRight className="size-4" aria-hidden="true" />
					</button>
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
