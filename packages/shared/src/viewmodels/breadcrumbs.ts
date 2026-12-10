/**
 * Represents a single breadcrumb navigation item.
 * If `href` is provided, the item renders as a link; otherwise as plain text.
 */
export interface BreadcrumbItem {
	label: string;
	href?: string;
	icon?: "home";
}
