"use client";

import { Button, Input, LayerCard } from "@nocoo/basalt";
import { FilterBar } from "@nocoo/basalt/components/filter-bar";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@nocoo/basalt/components/select";
import { Search, X } from "@nocoo/basalt/icons";
import { useCallback, useEffect, useRef, useState } from "react";

export interface FilterDef {
	key: string;
	label: string;
	type: "search" | "select" | "toggle" | "numrange" | "daterange";
	options?: { value: string; label: string }[];
	placeholder?: string;
	minPlaceholder?: string;
	maxPlaceholder?: string;
}

export interface AdminFiltersProps {
	filters: FilterDef[];
	values: Record<string, string>;
	onFilterChange: (key: string, value: string) => void;
	onClearAll?: () => void;
}

/**
 * Resolve the placeholder text shown as the empty (clear-selection) option
 * for a select filter. Defaults to `全部${label}` when not specified, so the
 * empty state never reads like one of the option values (e.g. "已锁定").
 */
export function resolveSelectPlaceholder(filter: Pick<FilterDef, "label" | "placeholder">): string {
	return filter.placeholder ?? `全部${filter.label}`;
}

export function buildSelectOptions(
	filter: Pick<FilterDef, "label" | "placeholder" | "options">,
): { value: string; label: string }[] {
	const filtered = (filter.options ?? []).filter((opt) => opt.value !== "");
	return [{ value: "", label: resolveSelectPlaceholder(filter) }, ...filtered];
}

export function rangeMinKey(key: string): string {
	return `${key}Min`;
}
export function rangeMaxKey(key: string): string {
	return `${key}Max`;
}

/**
 * Convert an HTML date input value (`YYYY-MM-DD`, local-day semantics) to
 * a unix-seconds bound. `Start` returns 00:00:00 of that local day; `End`
 * returns 23:59:59 of that local day. Returns `null` for empty / malformed
 * / out-of-range input so the caller can drop the bound silently.
 *
 * Inclusive on both ends — matches `range` filter semantics in worker
 * `crud.ts` (`column >= ?Min AND column <= ?Max`).
 */
function parseDateInput(yyyymmdd: string): { y: number; m: number; d: number } | null {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(yyyymmdd.trim());
	if (!match) return null;
	const y = Number(match[1]);
	const m = Number(match[2]);
	const d = Number(match[3]);
	if (m < 1 || m > 12 || d < 1 || d > 31) return null;
	return { y, m, d };
}

function buildDate(y: number, m: number, d: number, h: number, mi: number, s: number): Date | null {
	const date = new Date(y, m - 1, d, h, mi, s, 0);
	if (
		date.getFullYear() !== y ||
		date.getMonth() !== m - 1 ||
		date.getDate() !== d ||
		Number.isNaN(date.getTime())
	) {
		return null;
	}
	return date;
}

export function dateInputToUnixSecondsStart(yyyymmdd: string): number | null {
	const parts = parseDateInput(yyyymmdd);
	if (!parts) return null;
	const date = buildDate(parts.y, parts.m, parts.d, 0, 0, 0);
	return date ? Math.floor(date.getTime() / 1000) : null;
}

export function dateInputToUnixSecondsEnd(yyyymmdd: string): number | null {
	const parts = parseDateInput(yyyymmdd);
	if (!parts) return null;
	const date = buildDate(parts.y, parts.m, parts.d, 23, 59, 59);
	return date ? Math.floor(date.getTime() / 1000) : null;
}

export function normalizeNumRangeBound(raw: string): string | null {
	const trimmed = raw.trim();
	if (trimmed === "") return null;
	const n = Number(trimmed);
	return Number.isFinite(n) ? String(n) : null;
}

export function AdminFilters({ filters, values, onFilterChange, onClearAll }: AdminFiltersProps) {
	const [searchInputs, setSearchInputs] = useState<Record<string, string>>(() => {
		const initial: Record<string, string> = {};
		for (const f of filters) if (f.type === "search") initial[f.key] = values[f.key] ?? "";
		return initial;
	});

	// H.2.1.1 — the parent→local sync must only fire on an actual
	// TRANSITION of `values[key]` from non-empty to empty (the real
	// "parent cleared this filter" signal). The naive version compared
	// only the current `parentVal` to "", which would fire every time
	// the parent re-rendered with `values.search === ""` — including
	// while the user was typing into an unsubmitted search box. The
	// bug: type "hel" into the subject box (local="hel",
	// parent.search=""), then change the forum dropdown → parent
	// rebuilds `values` (new object identity, search still "") → effect
	// fires and snaps local back to "" → user's pending text vanishes.
	//
	// We track the previous values via `useRef` and only treat
	// `prev[key] !== "" && current[key] === ""` as a parent-driven
	// clear. Initial mount sees prev === current, so no spurious clear.
	const prevValuesRef = useRef(values);
	useEffect(() => {
		const prev = prevValuesRef.current;
		const cur = values;
		prevValuesRef.current = cur;
		setSearchInputs((prevState) => {
			const next: Record<string, string> = { ...prevState };
			let changed = false;
			for (const f of filters) {
				if (f.type !== "search") continue;
				if (!(f.key in next)) {
					next[f.key] = cur[f.key] ?? "";
					changed = true;
					continue;
				}
				const prevVal = prev[f.key] ?? "";
				const curVal = cur[f.key] ?? "";
				if (prevVal !== "" && curVal === "" && next[f.key] !== "") {
					next[f.key] = "";
					changed = true;
				}
			}
			return changed ? next : prevState;
		});
	}, [filters, values]);

	const hasActiveFilters = Object.values(values).some((v) => v !== "");

	const handleSearchInputChange = useCallback((key: string, value: string) => {
		setSearchInputs((prev) => ({ ...prev, [key]: value }));
	}, []);

	const handleSearchSubmit = useCallback(
		(key: string, e: React.FormEvent) => {
			e.preventDefault();
			onFilterChange(key, searchInputs[key] ?? "");
		},
		[searchInputs, onFilterChange],
	);

	const handleSearchClear = useCallback(
		(key: string) => {
			setSearchInputs((prev) => ({ ...prev, [key]: "" }));
			onFilterChange(key, "");
		},
		[onFilterChange],
	);

	const controls = (
		<FilterBar label="筛选" active={hasActiveFilters} onClear={onClearAll} clearLabel="清除筛选">
			{filters.map((filter) => {
				if (filter.type === "search") {
					const inputVal = searchInputs[filter.key] ?? "";
					return (
						<form
							key={filter.key}
							onSubmit={(e) => handleSearchSubmit(filter.key, e)}
							className="relative w-full min-w-0 sm:w-auto"
						>
							<Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-basalt-muted-foreground" />
							<Input
								placeholder={filter.label}
								value={inputVal}
								onChange={(e) => handleSearchInputChange(filter.key, e.target.value)}
								aria-label={filter.label}
								className="h-8 w-full pl-8 pr-8 text-sm sm:w-[220px]"
							/>
							{inputVal && (
								<Button
									variant="ghost"
									size="icon"
									type="button"
									onClick={() => handleSearchClear(filter.key)}
									aria-label={`清除${filter.label}`}
									className="absolute right-1 top-1/2 h-7 w-7 -translate-y-1/2"
								>
									<X className="h-3.5 w-3.5" />
								</Button>
							)}
						</form>
					);
				}

				if (filter.type === "select" && filter.options) {
					return (
						<Select
							key={filter.key}
							value={values[filter.key] || "__empty__"}
							onValueChange={(selected) => {
								const value = selected === "__empty__" ? "" : selected;
								onFilterChange(filter.key, value);
							}}
						>
							<SelectTrigger aria-label={filter.label} className="h-8 w-auto max-w-full text-sm">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{buildSelectOptions(filter).map((option) => (
									<SelectItem key={option.value} value={String(option.value) || "__empty__"}>
										{option.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					);
				}

				if (filter.type === "toggle") {
					return (
						<Button
							key={filter.key}
							aria-pressed={values[filter.key] === "true"}
							variant={values[filter.key] === "true" ? "default" : "outline"}
							size="sm"
							onClick={() =>
								onFilterChange(filter.key, values[filter.key] === "true" ? "" : "true")
							}
						>
							{filter.label}
						</Button>
					);
				}

				if (filter.type === "numrange") {
					const minKey = rangeMinKey(filter.key);
					const maxKey = rangeMaxKey(filter.key);
					return (
						<div key={filter.key} className="flex max-w-full flex-wrap items-center gap-1.5">
							<span className="text-sm text-basalt-muted-foreground">{filter.label}</span>
							<Input
								type="number"
								inputMode="numeric"
								value={values[minKey] ?? ""}
								onChange={(e) => onFilterChange(minKey, e.target.value)}
								placeholder={filter.minPlaceholder ?? "最小"}
								aria-label={`${filter.label} 最小`}
								className="h-8 w-[76px] text-sm"
							/>
							<span className="text-sm text-basalt-muted-foreground">—</span>
							<Input
								type="number"
								inputMode="numeric"
								value={values[maxKey] ?? ""}
								onChange={(e) => onFilterChange(maxKey, e.target.value)}
								placeholder={filter.maxPlaceholder ?? "最大"}
								aria-label={`${filter.label} 最大`}
								className="h-8 w-[76px] text-sm"
							/>
						</div>
					);
				}

				if (filter.type === "daterange") {
					const minKey = rangeMinKey(filter.key);
					const maxKey = rangeMaxKey(filter.key);
					return (
						<div key={filter.key} className="flex max-w-full flex-wrap items-center gap-1.5">
							<span className="w-full text-xs text-basalt-muted-foreground sm:w-auto">
								{filter.label}
							</span>
							<Input
								type="date"
								value={values[minKey] ?? ""}
								onChange={(e) => onFilterChange(minKey, e.target.value)}
								placeholder={filter.minPlaceholder ?? "开始日期"}
								aria-label={`${filter.label} 开始日期`}
								className="h-8 min-w-0 w-[132px] text-xs"
							/>
							<span className="text-sm text-basalt-muted-foreground">—</span>
							<Input
								type="date"
								value={values[maxKey] ?? ""}
								onChange={(e) => onFilterChange(maxKey, e.target.value)}
								placeholder={filter.maxPlaceholder ?? "结束日期"}
								aria-label={`${filter.label} 结束日期`}
								className="h-8 min-w-0 w-[132px] text-xs"
							/>
						</div>
					);
				}

				return null;
			})}
		</FilterBar>
	);
	return filters.length > 3 ? <LayerCard padding="sm">{controls}</LayerCard> : controls;
}
