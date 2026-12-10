"use client";

import { useCallback, useEffect, useState } from "react";
import {
	dateInputToUnixSecondsEnd,
	dateInputToUnixSecondsStart,
	normalizeNumRangeBound,
	rangeMaxKey,
	rangeMinKey,
} from "@/components/admin/admin-filters";
import { extractErrorMessage } from "@/lib/admin-error";
import {
	batchSetStatus,
	purgeUser,
	type User,
	type UserUpdate,
	updateUser,
} from "@/viewmodels/admin/users";

export interface PaginationInfo {
	page: number;
	pages: number;
	total: number;
	limit: number;
}

export interface UserFilters {
	search: string;
	status: string;
	role: string;
	regIp: string;
	lastIp: string;
	regDateMin: string;
	regDateMax: string;
	lastLoginMin: string;
	lastLoginMax: string;
	threadsMin: string;
	threadsMax: string;
	postsMin: string;
	postsMax: string;
	creditsMin: string;
	creditsMax: string;
	emailVerified: string;
	hasAvatar: string;
	[key: string]: string;
}

/**
 * Per-id outcome of a serial batch purge run. Failed entries carry the
 * extracted human message so the operator can see *why* — never silently
 * dropped (Batch G of task #15).
 */
export interface PurgeBatchOutcome {
	succeeded: number[];
	failed: { id: number; error: string }[];
}

export interface UsersAdminState {
	data: User[];
	pagination: PaginationInfo;
	loading: boolean;
	filters: UserFilters;
	selectedIds: Set<string | number>;
	editUser: User | null;
	editLoading: boolean;
	editError: string | null;
	statusBatch: { ids: number[]; status: -1 | 0 } | null;
	statusBatchLoading: boolean;
	statusBatchError: string | null;
	purgeBatchOpen: boolean;
	purgeBatchLoading: boolean;
	purgeBatchError: string | null;
	purgeBatchSummary: PurgeBatchOutcome | null;
	detailUserId: number | null;
}

export interface UsersAdminActions {
	fetchData: (page?: number) => Promise<void>;
	handlePageChange: (page: number) => void;
	handleFilterChange: (key: string, value: string) => void;
	handleClearFilters: () => void;
	openEditDialog: (user: User) => void;
	closeEditDialog: () => void;
	handleEditSave: (id: number, update: UserUpdate) => Promise<void>;
	handleBatchAction: (key: string) => Promise<void>;
	closeStatusBatchDialog: () => void;
	handleStatusBatchConfirm: () => Promise<void>;
	setSelectedIds: (ids: Set<string | number>) => void;
	closePurgeBatchDialog: () => void;
	clearPurgeBatchSummary: () => void;
	handlePurgeBatchConfirm: () => Promise<void>;
	openDetail: (userId: number) => void;
	closeDetail: () => void;
	/**
	 * Re-fetch the current page using the current filters and limit.
	 * Used by `<UserDetailDialog onChanged>` to refresh row data after
	 * an in-dialog mutation (edit / ban / unban / purge) so the table
	 * doesn't show stale status badges once the dialog closes. Selection
	 * is intentionally left alone — even if a purged id is still in
	 * `selectedIds`, subsequent batch actions ignore non-existent ids
	 * server-side, and forcibly clearing here would surprise operators
	 * who explicitly selected for follow-up.
	 */
	reloadCurrentPage: () => Promise<void>;
}

export interface UseUsersAdminReturn {
	state: UsersAdminState;
	actions: UsersAdminActions;
}

export interface UseUsersAdminOptions {
	initialPageSize?: number;
	initialFilters?: Partial<UserFilters>;
}

const DEFAULT_FILTERS: UserFilters = {
	search: "",
	status: "",
	role: "",
	regIp: "",
	lastIp: "",
	regDateMin: "",
	regDateMax: "",
	lastLoginMin: "",
	lastLoginMax: "",
	threadsMin: "",
	threadsMax: "",
	postsMin: "",
	postsMax: "",
	creditsMin: "",
	creditsMax: "",
	emailVerified: "",
	hasAvatar: "",
};

const DEFAULT_PAGINATION: PaginationInfo = {
	page: 1,
	pages: 0,
	total: 0,
	limit: 100,
};

export function buildUserSearchParams(
	page: number,
	limit: number,
	filters: UserFilters,
): URLSearchParams {
	const params = new URLSearchParams();
	params.set("page", String(page));
	params.set("limit", String(limit));
	const search = filters.search.trim();
	if (/^uid:\d+$/i.test(search)) params.set("id", search.slice(4));
	else if (search.includes("@")) params.set("email", search);
	else if (search) params.set("username", search);
	if (filters.status) params.set("status", filters.status);
	if (filters.role) params.set("role", filters.role);
	if (filters.regIp) params.set("regIp", filters.regIp);
	if (filters.lastIp) params.set("lastIp", filters.lastIp);
	if (filters.emailVerified) params.set("emailVerified", filters.emailVerified);
	if (filters.hasAvatar) params.set("hasAvatar", filters.hasAvatar);

	const regDateMin = dateInputToUnixSecondsStart(filters.regDateMin);
	if (regDateMin !== null) params.set(rangeMinKey("regDate"), String(regDateMin));
	const regDateMax = dateInputToUnixSecondsEnd(filters.regDateMax);
	if (regDateMax !== null) params.set(rangeMaxKey("regDate"), String(regDateMax));

	const lastLoginMin = dateInputToUnixSecondsStart(filters.lastLoginMin);
	if (lastLoginMin !== null) params.set(rangeMinKey("lastLogin"), String(lastLoginMin));
	const lastLoginMax = dateInputToUnixSecondsEnd(filters.lastLoginMax);
	if (lastLoginMax !== null) params.set(rangeMaxKey("lastLogin"), String(lastLoginMax));

	const numRanges: Array<[keyof UserFilters & string, keyof UserFilters & string, string]> = [
		["threadsMin", "threadsMax", "threads"],
		["postsMin", "postsMax", "posts"],
		["creditsMin", "creditsMax", "credits"],
	];
	for (const [minField, maxField, paramBase] of numRanges) {
		const min = normalizeNumRangeBound(filters[minField] ?? "");
		if (min !== null) params.set(rangeMinKey(paramBase), min);
		const max = normalizeNumRangeBound(filters[maxField] ?? "");
		if (max !== null) params.set(rangeMaxKey(paramBase), max);
	}

	return params;
}

export function parseUsersResponse(
	json: { data?: User[]; meta?: Partial<PaginationInfo> },
	fallbackPage: number,
): { data: User[]; pagination: PaginationInfo } {
	return {
		data: json.data ?? [],
		pagination: {
			page: json.meta?.page ?? fallbackPage,
			pages: json.meta?.pages ?? 0,
			total: json.meta?.total ?? 0,
			limit: json.meta?.limit ?? 100,
		},
	};
}

/**
 * Run a batch purge serially (Batch G of task #15).
 *
 * Reviewer constraint: do NOT introduce a worker batch endpoint; the
 * existing single-user purge handler is the source of truth (covers
 * staff guard, tombstone, R2). The UI loops one id at a time and
 * collects per-id outcomes so neither success nor failure is silently
 * dropped.
 *
 * Pure function — no React/state coupling — so it can be tested
 * standalone with a stubbed `purgeFn`.
 *
 * @param ids     Selected user ids in iteration order.
 * @param purgeFn Per-id mutation; must throw on failure.
 */
export async function runPurgeBatchSerial(
	ids: number[],
	purgeFn: (id: number) => Promise<unknown>,
): Promise<PurgeBatchOutcome> {
	const succeeded: number[] = [];
	const failed: { id: number; error: string }[] = [];
	for (const id of ids) {
		try {
			await purgeFn(id);
			succeeded.push(id);
		} catch (err) {
			failed.push({ id, error: extractErrorMessage(err, "彻底清除失败") });
		}
	}
	return { succeeded, failed };
}

export function formatPurgeBatchSummary(outcome: PurgeBatchOutcome): string | null {
	const { succeeded, failed } = outcome;
	if (succeeded.length === 0 && failed.length === 0) return null;
	const head = `批量清除完成：成功 ${succeeded.length}，失败 ${failed.length}`;
	if (failed.length === 0) return head;
	const sample = failed
		.slice(0, 3)
		.map((f) => `#${f.id}: ${f.error}`)
		.join("；");
	const more = failed.length > 3 ? ` 等 ${failed.length} 项` : "";
	return `${head}（${sample}${more}）`;
}

export function useUsersAdmin(options: UseUsersAdminOptions = {}): UseUsersAdminReturn {
	const { initialPageSize = 20, initialFilters } = options;

	const [data, setData] = useState<User[]>([]);
	const [pagination, setPagination] = useState<PaginationInfo>({
		...DEFAULT_PAGINATION,
		limit: initialPageSize,
	});
	const [loading, setLoading] = useState(true);
	const [filters, setFilters] = useState<UserFilters>(() => {
		if (!initialFilters) return DEFAULT_FILTERS;
		const merged = { ...DEFAULT_FILTERS };
		for (const [key, value] of Object.entries(initialFilters)) {
			if (value !== undefined) {
				merged[key] = value;
			}
		}
		return merged;
	});
	const [selectedIds, setSelectedIds] = useState<Set<string | number>>(new Set());

	const [editUser, setEditUser] = useState<User | null>(null);
	const [editLoading, setEditLoading] = useState(false);
	const [editError, setEditError] = useState<string | null>(null);
	const [statusBatch, setStatusBatch] = useState<UsersAdminState["statusBatch"]>(null);
	const [statusBatchLoading, setStatusBatchLoading] = useState(false);
	const [statusBatchError, setStatusBatchError] = useState<string | null>(null);

	const [purgeBatchOpen, setPurgeBatchOpen] = useState(false);
	const [purgeBatchLoading, setPurgeBatchLoading] = useState(false);
	const [purgeBatchError, setPurgeBatchError] = useState<string | null>(null);
	const [purgeBatchSummary, setPurgeBatchSummary] = useState<PurgeBatchOutcome | null>(null);

	// Detail dialog state (task #9 Phase C). Lives next to filters/
	// selection so closing the dialog never resets either.
	const [detailUserId, setDetailUserId] = useState<number | null>(null);

	const fetchData = useCallback(
		async (page = 1) => {
			setLoading(true);
			try {
				const params = buildUserSearchParams(page, pagination.limit, filters);
				const res = await fetch(`/api/admin/users?${params.toString()}`);
				const json = await res.json();
				const { data: userData, pagination: paginationData } = parseUsersResponse(json, page);
				setData(userData);
				setPagination(paginationData);
			} catch {
				setData([]);
			} finally {
				setLoading(false);
			}
		},
		[filters, pagination.limit],
	);

	useEffect(() => {
		fetchData(1);
	}, [fetchData]);

	const handlePageChange = useCallback(
		(page: number) => {
			fetchData(page);
		},
		[fetchData],
	);

	const handleFilterChange = useCallback((key: string, value: string) => {
		setFilters((prev) => ({ ...prev, [key]: value }));
	}, []);

	const handleClearFilters = useCallback(() => {
		setFilters(DEFAULT_FILTERS);
	}, []);

	const openEditDialog = useCallback((user: User) => {
		setEditUser(user);
		setEditError(null);
	}, []);

	const closeEditDialog = useCallback(() => {
		setEditUser(null);
		setEditError(null);
	}, []);

	const handleEditSave = useCallback(
		async (id: number, update: UserUpdate) => {
			setEditLoading(true);
			setEditError(null);
			try {
				await updateUser(id, update);
				setEditUser(null);
				fetchData(pagination.page);
			} catch (err) {
				setEditError(extractErrorMessage(err, "保存用户失败"));
			} finally {
				setEditLoading(false);
			}
		},
		[fetchData, pagination.page],
	);

	const handleBatchAction = useCallback(
		async (key: string) => {
			if (statusBatchLoading || purgeBatchLoading) return;
			const ids = Array.from(selectedIds).map(Number);
			if (ids.length === 0) return;

			if (key === "ban" || key === "activate") {
				setStatusBatchError(null);
				setStatusBatch({ ids, status: key === "ban" ? -1 : 0 });
			} else if (key === "purge") {
				setPurgeBatchError(null);
				setPurgeBatchSummary(null);
				setPurgeBatchOpen(true);
			}
		},
		[selectedIds, statusBatchLoading, purgeBatchLoading],
	);

	const closeStatusBatchDialog = useCallback(() => {
		if (statusBatchLoading) return;
		setStatusBatch(null);
		setStatusBatchError(null);
	}, [statusBatchLoading]);

	const handleStatusBatchConfirm = useCallback(async () => {
		if (!statusBatch || statusBatchLoading || purgeBatchLoading) return;
		setStatusBatchLoading(true);
		setStatusBatchError(null);
		try {
			await batchSetStatus(statusBatch.ids, statusBatch.status);
			setStatusBatch(null);
			setSelectedIds(new Set());
			await fetchData(pagination.page);
		} catch (error) {
			setStatusBatchError(extractErrorMessage(error, "批量更新用户状态失败，请重试"));
		} finally {
			setStatusBatchLoading(false);
		}
	}, [statusBatch, statusBatchLoading, purgeBatchLoading, fetchData, pagination.page]);

	const closePurgeBatchDialog = useCallback(() => {
		if (purgeBatchLoading) return;
		setPurgeBatchOpen(false);
		setPurgeBatchError(null);
	}, [purgeBatchLoading]);

	const clearPurgeBatchSummary = useCallback(() => {
		setPurgeBatchSummary(null);
	}, []);

	const handlePurgeBatchConfirm = useCallback(async () => {
		const ids = Array.from(selectedIds).map(Number);
		if (ids.length === 0) {
			setPurgeBatchError("未选择任何用户");
			return;
		}
		setPurgeBatchLoading(true);
		setPurgeBatchError(null);
		try {
			const outcome = await runPurgeBatchSerial(ids, purgeUser);
			setPurgeBatchSummary(outcome);
			setPurgeBatchOpen(false);
			// Always reload + clear selection — even if every id failed,
			// because the page may have transient state (status badges)
			// out of sync with reality.
			setSelectedIds(new Set());
			fetchData(pagination.page);
		} finally {
			setPurgeBatchLoading(false);
		}
	}, [selectedIds, fetchData, pagination.page]);

	const openDetail = useCallback((id: number) => {
		setDetailUserId(id);
	}, []);

	const closeDetail = useCallback(() => {
		setDetailUserId(null);
	}, []);

	const reloadCurrentPage = useCallback(async () => {
		await fetchData(pagination.page);
	}, [fetchData, pagination.page]);

	return {
		state: {
			data,
			pagination,
			loading,
			filters,
			selectedIds,
			editUser,
			editLoading,
			editError,
			statusBatch,
			statusBatchLoading,
			statusBatchError,
			purgeBatchOpen,
			purgeBatchLoading,
			purgeBatchError,
			purgeBatchSummary,
			detailUserId,
		},
		actions: {
			fetchData,
			handlePageChange,
			handleFilterChange,
			handleClearFilters,
			openEditDialog,
			closeEditDialog,
			handleEditSave,
			handleBatchAction,
			closeStatusBatchDialog,
			handleStatusBatchConfirm,
			setSelectedIds,
			closePurgeBatchDialog,
			clearPurgeBatchSummary,
			handlePurgeBatchConfirm,
			openDetail,
			closeDetail,
			reloadCurrentPage,
		},
	};
}
