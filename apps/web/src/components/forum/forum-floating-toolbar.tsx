"use client";

import { useCallback, useState } from "react";
import { FloatingToolbar } from "@/components/forum/floating-toolbar";
import { NewThreadDialog } from "@/components/forum/new-thread-dialog";
import type { ForumThreadTypesPublic } from "@/viewmodels/forum/thread-types";
import { writeGatePreflight } from "@/viewmodels/forum/write-gate";

interface ForumFloatingToolbarProps {
	page: number;
	pages: number;
	basePath: string;
	backHref?: string;
	forumId?: number;
	forumName?: string;
	showNewThread?: boolean;
	selfEmailVerifiedAt?: number | null;
	extraParams?: Record<string, string>;
	threadTypes?: ForumThreadTypesPublic | null;
}

export function ForumFloatingToolbar({
	page,
	pages,
	basePath,
	backHref = "/",
	forumId,
	forumName,
	showNewThread = false,
	selfEmailVerifiedAt = null,
	extraParams,
	threadTypes = null,
}: ForumFloatingToolbarProps) {
	const [dialogOpen, setDialogOpen] = useState(false);

	const prevHref = page > 1 ? buildPageHref(basePath, page - 1, extraParams) : null;
	const nextHref = page < pages ? buildPageHref(basePath, page + 1, extraParams) : null;

	const handleNewThread = useCallback(async () => {
		if (await writeGatePreflight(selfEmailVerifiedAt, "thread")) return;
		setDialogOpen(true);
	}, [selfEmailVerifiedAt]);

	return (
		<>
			<FloatingToolbar
				prevHref={prevHref}
				nextHref={nextHref}
				backHref={backHref}
				actionType={showNewThread ? "new-thread" : "none"}
				onAction={showNewThread ? handleNewThread : undefined}
				jumpPage={pages > 1 ? { basePath, pages, extraParams } : undefined}
			/>
			{showNewThread && forumId != null && forumName && (
				<NewThreadDialog
					open={dialogOpen}
					onOpenChange={setDialogOpen}
					forumId={forumId}
					forumName={forumName}
					threadTypes={threadTypes}
				/>
			)}
		</>
	);
}

function buildPageHref(
	basePath: string,
	page: number,
	extraParams: Record<string, string> | undefined,
): string {
	const [pathOnly, existingQs = ""] = basePath.split("?");
	const path = page > 1 ? `${pathOnly}/${page}` : pathOnly;
	const params = new URLSearchParams(existingQs);
	// Legacy callers might pass `?page=N` already baked into basePath — clear it.
	params.delete("page");
	if (extraParams) {
		for (const [k, v] of Object.entries(extraParams)) params.set(k, v);
	}
	const qs = params.toString();
	return qs ? `${path}?${qs}` : path;
}
