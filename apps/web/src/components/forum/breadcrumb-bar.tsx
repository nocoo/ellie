import { type BreadcrumbItem, Breadcrumbs } from "@/components/layout/breadcrumbs";

interface BreadcrumbBarProps {
	items: BreadcrumbItem[];
	mobileCompact?: "none" | "hide-intermediate";
}

export function BreadcrumbBar({ items, mobileCompact = "none" }: BreadcrumbBarProps) {
	if (items.length <= 1) return null;
	return (
		<div className="py-2">
			<Breadcrumbs items={items} mobileCompact={mobileCompact} />
		</div>
	);
}
