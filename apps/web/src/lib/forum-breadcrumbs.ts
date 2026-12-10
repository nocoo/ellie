import type { BreadcrumbItem } from "@ellie/shared";
import type { Forum } from "@ellie/types";
import type { AncestorItem } from "./forum-data";

const DEFAULT_HOME_LABEL = "同济网论坛";

function makeHome(label: string = DEFAULT_HOME_LABEL): BreadcrumbItem {
	return { label, href: "/", icon: "home" };
}

function forumCrumbs(items: { id: number; name: string }[]): BreadcrumbItem[] {
	return items.map((f) => ({ label: f.name, href: `/forums/${f.id}` }));
}

export function buildForumBreadcrumbs(ancestors: Forum[], homeLabel?: string): BreadcrumbItem[] {
	const home = makeHome(homeLabel);
	if (ancestors.length === 0) return [home];
	const last = ancestors[ancestors.length - 1] as Forum;
	return [home, ...forumCrumbs(ancestors.slice(0, -1)), { label: last.name }];
}

export function buildThreadBreadcrumbs(
	ancestors: Forum[],
	subject: string,
	homeLabel?: string,
): BreadcrumbItem[] {
	return [makeHome(homeLabel), ...forumCrumbs(ancestors), { label: subject }];
}

export function buildUserBreadcrumbs(username: string, homeLabel?: string): BreadcrumbItem[] {
	return [makeHome(homeLabel), { label: "用户" }, { label: username }];
}

export function buildForumBreadcrumbsFromAncestors(
	ancestors: AncestorItem[],
	forumName: string,
	homeLabel?: string,
): BreadcrumbItem[] {
	return [makeHome(homeLabel), ...forumCrumbs(ancestors), { label: forumName }];
}

export function buildThreadBreadcrumbsFromAncestors(
	ancestors: AncestorItem[],
	forumId: number,
	forumName: string,
	subject: string,
	homeLabel?: string,
): BreadcrumbItem[] {
	return [
		makeHome(homeLabel),
		...forumCrumbs(ancestors),
		{ label: forumName, href: `/forums/${forumId}` },
		{ label: subject },
	];
}

export function buildNewThreadBreadcrumbsFromAncestors(
	ancestors: AncestorItem[],
	forumId: number,
	forumName: string,
	homeLabel?: string,
): BreadcrumbItem[] {
	return [
		makeHome(homeLabel),
		...forumCrumbs(ancestors),
		{ label: forumName, href: `/forums/${forumId}` },
		{ label: "发表主题" },
	];
}
