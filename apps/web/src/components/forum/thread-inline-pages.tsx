// components/forum/thread-inline-pages.tsx — Discuz inline page links
// Displayed to the right of the thread title: ...2 3 4 5..8
// Matches forumdisplay_list.htm <span class="tps">

import Link from "next/link";
import {
	getInlinePageItems,
	getThreadPageCount,
	getThreadPageUrl,
	type InlinePageItem,
} from "@/viewmodels/forum/thread-list";

interface ThreadInlinePagesProps {
	threadId: number;
	replies: number;
	postsPerPage: number;
	returnTo?: string;
}

export function ThreadInlinePages({
	threadId,
	replies,
	postsPerPage,
	returnTo,
}: ThreadInlinePagesProps) {
	const pageCount = getThreadPageCount(replies, postsPerPage);
	if (pageCount <= 1) return null;

	const items = getInlinePageItems(pageCount);

	return (
		<span className="inline-flex items-center gap-0.5 shrink-0 text-xs text-basalt-muted-foreground">
			{items.map((item, i) => (
				<InlinePageLink
					key={itemKey(item, i)}
					item={item}
					threadId={threadId}
					returnTo={returnTo}
				/>
			))}
		</span>
	);
}

function InlinePageLink({
	item,
	threadId,
	returnTo,
}: {
	item: InlinePageItem;
	threadId: number;
	returnTo?: string;
}) {
	if (item === "ellipsis") {
		return <span className="px-0.5 select-none">...</span>;
	}
	return (
		<Link
			href={getThreadPageUrl(threadId, item, returnTo)}
			prefetch={false}
			className="inline-flex min-h-6 min-w-6 items-center justify-center rounded px-1 hover:bg-basalt-accent/60 hover:text-basalt-primary transition-colors tabular-nums"
		>
			{item}
		</Link>
	);
}

function itemKey(item: InlinePageItem, index: number): string {
	return item === "ellipsis" ? `e${index}` : `p${item}`;
}
