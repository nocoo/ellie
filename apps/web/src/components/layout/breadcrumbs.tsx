import type { BreadcrumbItem } from "@ellie/shared";
import { ChevronRight, Home } from "@nocoo/basalt/icons";
import Link from "next/link";

export type { BreadcrumbItem } from "@ellie/shared";

type MobileCompactMode = "none" | "hide-intermediate";

interface BreadcrumbsProps {
	items: BreadcrumbItem[];
	mobileCompact?: MobileCompactMode;
}

export function Breadcrumbs({ items, mobileCompact = "none" }: BreadcrumbsProps) {
	const mobileHiddenIndices = new Set<number>();
	if (mobileCompact === "hide-intermediate") {
		let lastLinkedIndex = -1;
		for (let i = 0; i < items.length; i++) {
			if (items[i]?.href !== undefined) lastLinkedIndex = i;
		}
		// Hide every linked intermediate segment except index 0 (home) and
		// the last linked one. Non-linked segments (current page) stay
		// visible because they carry the user's current context.
		for (let i = 1; i < items.length; i++) {
			const item = items[i];
			if (!item) continue;
			if (item.href === undefined) continue;
			if (i === lastLinkedIndex) continue;
			mobileHiddenIndices.add(i);
		}
	}

	return (
		<nav
			aria-label="面包屑"
			className="flex flex-wrap items-center gap-1 text-sm text-basalt-muted-foreground"
		>
			{items.map((item, index) => {
				const mobileHidden = mobileHiddenIndices.has(index);
				return (
					<span
						key={item.label}
						className={`flex min-w-0 max-w-full items-center gap-1${mobileHidden ? " hidden sm:inline-flex" : ""}`}
						data-testid={mobileHidden ? "breadcrumb-segment-mobile-hidden" : "breadcrumb-segment"}
					>
						{index > 0 && <ChevronRight className="h-3 w-3 shrink-0" aria-hidden="true" />}
						{item.href ? (
							<Link
								prefetch={false}
								href={item.href}
								className="flex min-w-0 items-center gap-1 break-words hover:text-basalt-foreground transition-colors"
							>
								{item.icon === "home" && (
									<Home className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
								)}
								<span className="min-w-0 break-words">{item.label}</span>
							</Link>
						) : (
							<span
								aria-current={index === items.length - 1 ? "page" : undefined}
								className="min-w-0 break-words text-basalt-foreground font-medium"
							>
								{item.label}
							</span>
						)}
					</span>
				);
			})}
		</nav>
	);
}
