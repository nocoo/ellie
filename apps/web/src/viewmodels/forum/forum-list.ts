import { contentToText } from "@ellie/shared/content";
import {
	buildForumTree,
	type Forum,
	type ForumTreeNode,
	filterVisibleForums,
	type VisibilityContext,
} from "@ellie/types";

export interface ForumListState {
	tree: ForumTreeNode[];
	loading: boolean;
	error: string | null;
}

export function buildVisibleTree(forums: Forum[], ctx?: VisibilityContext): ForumTreeNode[] {
	const tree = buildForumTree(forums);
	return tree
		.map((node) => filterVisibleForums(node, ctx))
		.filter((n): n is ForumTreeNode => n !== null);
}

export function formatCount(n: number): string {
	return n.toLocaleString("zh-CN");
}

export function parseModerators(moderators: string): string[] {
	if (!moderators) return [];
	return moderators
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
}

export const GRID_THRESHOLD = 10;

export function totalStats(node: ForumTreeNode): { threads: number; posts: number } {
	let threads = node.threads;
	let posts = node.posts;
	for (const child of node.children) {
		const childStats = totalStats(child);
		threads += childStats.threads;
		posts += childStats.posts;
	}
	return { threads, posts };
}

export function hasRecentForumActivity(lastPostAt: number, now = Date.now() / 1000): boolean {
	return lastPostAt > 0 && lastPostAt > now - 86400 && lastPostAt <= now;
}

const GLUED_BRACKET_PREFIX_RE = /^(\[[^\]\r\n]{1,24}\])(\S)/;

/** Plain-text description for homepage/list cards: strips legacy HTML and separates leading [tag]. */
export function formatForumCardDescription(raw: string | null | undefined): string {
	const plain = contentToText(raw);
	if (!plain) return "";
	return plain.replace(GLUED_BRACKET_PREFIX_RE, "$1 $2");
}

/** Cap inline moderators so Row 1 stays single-line while preserving overflow count. */
export function sliceInlineModerators<T>(
	mods: readonly T[],
	maxVisible: number,
): { visible: T[]; overflow: number } {
	const cap = maxVisible > 0 ? Math.floor(maxVisible) : 0;
	if (mods.length <= cap) return { visible: [...mods], overflow: 0 };
	return { visible: mods.slice(0, cap), overflow: mods.length - cap };
}

export function needsGridTailSpacer(count: number): boolean {
	return count > 0 && count % 2 === 1;
}
