"use client";

import { Button } from "@nocoo/basalt/components/button";
import { FilterChip } from "@nocoo/basalt/components/filter-bar";
import { Input } from "@nocoo/basalt/components/input";
import { Popover, PopoverContent, PopoverTrigger } from "@nocoo/basalt/components/popover";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@nocoo/basalt/components/select";
import { Check, ChevronsUpDown, Search, X } from "@nocoo/basalt/icons";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import type { DigestFilterForum } from "@/viewmodels/forum/digest.server";

interface DigestFiltersClientProps {
	years: number[];
	forums: DigestFilterForum[];
	currentYear?: number;
	currentForumId?: number;
	currentForumName?: string;
	currentLevel?: number;
}

export function DigestFiltersClient({
	years,
	forums,
	currentYear,
	currentForumId,
	currentForumName,
	currentLevel,
}: DigestFiltersClientProps) {
	const router = useRouter();
	const [forumOpen, setForumOpen] = useState(false);
	const [forumSearch, setForumSearch] = useState("");

	const yearOptions = useMemo(
		() => [
			{ value: "all", label: "全部年份" },
			...years.map((year) => ({ value: String(year), label: `${year} 年` })),
		],
		[years],
	);

	const filteredForums = useMemo(() => {
		if (!forumSearch.trim()) return forums;
		const keyword = forumSearch.toLowerCase();
		return forums.filter((f) => f.name.toLowerCase().includes(keyword));
	}, [forums, forumSearch]);

	const buildFilterUrl = (params: { year?: number | null; forum?: number | null }) => {
		const searchParams = new URLSearchParams();
		if (currentLevel) searchParams.set("level", String(currentLevel));

		const newYear = params.year === null ? undefined : (params.year ?? currentYear);
		if (newYear) searchParams.set("year", String(newYear));

		const newForum = params.forum === null ? undefined : (params.forum ?? currentForumId);
		if (newForum) searchParams.set("forum", String(newForum));

		const qs = searchParams.toString();
		return qs ? `/digest?${qs}` : "/digest";
	};

	const handleYearChange = (value: string) => {
		if (value === "all") {
			router.push(buildFilterUrl({ year: null }));
		} else {
			router.push(buildFilterUrl({ year: Number.parseInt(value, 10) }));
		}
	};

	const handleForumSelect = (forumId: number) => {
		setForumOpen(false);
		setForumSearch("");
		router.push(buildFilterUrl({ forum: forumId }));
	};

	const handleClearForum = () => {
		router.push(buildFilterUrl({ forum: null }));
	};

	const handleClearAll = () => {
		const params = new URLSearchParams();
		if (currentLevel) params.set("level", String(currentLevel));
		const qs = params.toString();
		router.push(qs ? `/digest?${qs}` : "/digest");
	};

	const hasActiveFilters = currentYear || currentForumId;

	return (
		<div className="mb-4 flex flex-wrap items-center gap-2 rounded-basalt-lg border border-basalt-border bg-basalt-muted/20 p-3">
			<div className="w-32">
				<Select value={currentYear ? String(currentYear) : "all"} onValueChange={handleYearChange}>
					<SelectTrigger id="digest-year" aria-label="精华年份" size="sm" className="w-full">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{yearOptions.map((option) => (
							<SelectItem key={option.value} value={option.value}>
								{option.label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>

			<Popover open={forumOpen} onOpenChange={setForumOpen}>
				<PopoverTrigger asChild>
					<Button
						type="button"
						variant="outline"
						size="sm"
						className={cn(
							"min-w-36 max-w-52 justify-between font-normal",
							!currentForumId && "text-basalt-muted-foreground",
						)}
					>
						<span className="truncate">{currentForumName || "选择版块"}</span>
						<ChevronsUpDown className="h-3 w-3 shrink-0 opacity-50" />
					</Button>
				</PopoverTrigger>
				<PopoverContent align="start" className="w-64 p-2">
					<div className="relative mb-2">
						<Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-basalt-muted-foreground" />
						<Input
							type="text"
							placeholder="搜索版块..."
							aria-label="搜索版块"
							value={forumSearch}
							onChange={(e) => setForumSearch(e.target.value)}
							size="sm"
							className="pl-8"
							autoFocus
						/>
					</div>

					<div className="max-h-60 overflow-y-auto">
						{filteredForums.length === 0 ? (
							<div className="py-4 text-center text-xs text-basalt-muted-foreground">
								未找到版块
							</div>
						) : (
							<div className="space-y-1">
								{filteredForums.map((forum) => (
									<Button
										key={forum.id}
										type="button"
										variant="ghost"
										size="sm"
										aria-pressed={currentForumId === forum.id}
										onClick={() => handleForumSelect(forum.id)}
										className="w-full justify-start font-normal"
									>
										<Check
											className={cn(
												"mr-1 h-3.5 w-3.5 shrink-0",
												currentForumId === forum.id ? "opacity-100" : "opacity-0",
											)}
										/>
										<span className="truncate flex-1 text-left">{forum.name}</span>
										<span className="text-basalt-muted-foreground ml-1">({forum.digestCount})</span>
									</Button>
								))}
							</div>
						)}
					</div>
				</PopoverContent>
			</Popover>

			{hasActiveFilters && (
				<Button
					variant="ghost"
					size="sm"
					className="text-basalt-muted-foreground hover:text-basalt-foreground"
					onClick={handleClearAll}
				>
					<X className="h-3 w-3" />
					清除筛选
				</Button>
			)}

			{currentYear && (
				<FilterChip
					label="年份"
					value={`${currentYear} 年`}
					removeLabel="清除年份筛选"
					onRemove={() => router.push(buildFilterUrl({ year: null }))}
				/>
			)}
			{currentForumName && (
				<FilterChip
					label="版块"
					value={currentForumName}
					removeLabel="清除版块筛选"
					onRemove={handleClearForum}
				/>
			)}
		</div>
	);
}
