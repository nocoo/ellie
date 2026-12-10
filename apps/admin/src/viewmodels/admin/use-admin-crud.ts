"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PaginationInfo } from "@/components/admin/admin-pagination";
import { extractErrorMessage } from "@/lib/admin-error";
import type { PaginationMeta } from "@/lib/api-client";

export interface AdminListOptions {
	limit?: number;
	clearSelectionOnFetch?: boolean;
	errorFallback?: string;
}

export function useAdminList<T>(
	fetcher: (page: number, limit: number) => Promise<{ data: T[]; meta?: Partial<PaginationMeta> }>,
	options?: AdminListOptions,
) {
	const initialLimit = options?.limit ?? 20;
	const clearSelection = options?.clearSelectionOnFetch ?? false;
	const errorFallback = options?.errorFallback ?? "加载失败";

	const [data, setData] = useState<T[]>([]);
	const [pagination, setPagination] = useState<PaginationInfo>({
		page: 1,
		pages: 0,
		total: 0,
		limit: initialLimit,
	});
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [selectedIds, setSelectedIds] = useState<Set<string | number>>(new Set());

	const pageRef = useRef(1);
	const limitRef = useRef(initialLimit);
	const reqIdRef = useRef(0);

	const fetchPage = useCallback(
		async (page = 1) => {
			const reqId = ++reqIdRef.current;
			setLoading(true);
			setError(null);
			if (clearSelection) setSelectedIds(new Set());
			try {
				const res = await fetcher(page, limitRef.current);
				if (reqId !== reqIdRef.current) return;
				const nextPage = res.meta?.page ?? page;
				const nextLimit = res.meta?.limit ?? limitRef.current;
				pageRef.current = nextPage;
				limitRef.current = nextLimit;
				setData(res.data ?? []);
				setPagination({
					page: nextPage,
					pages: res.meta?.pages ?? 0,
					total: res.meta?.total ?? 0,
					limit: nextLimit,
				});
			} catch (err) {
				if (reqId !== reqIdRef.current) return;
				setData([]);
				setError(extractErrorMessage(err, errorFallback));
				setPagination((prev) => ({ ...prev, page: 1, pages: 0, total: 0 }));
			} finally {
				if (reqId === reqIdRef.current) setLoading(false);
			}
		},
		[fetcher, clearSelection, errorFallback],
	);

	useEffect(() => {
		void fetchPage(1);
	}, [fetchPage]);

	const refresh = useCallback(() => fetchPage(pageRef.current), [fetchPage]);
	const clearSelectionIds = useCallback(() => setSelectedIds(new Set()), []);

	return {
		data,
		pagination,
		loading,
		error,
		selectedIds,
		setSelectedIds,
		clearSelection: clearSelectionIds,
		fetchPage,
		refresh,
	};
}

export interface ConfirmRequest {
	title: string;
	description: string;
	variant?: "default" | "destructive";
	requireInput?: string;
	errorFallback?: string;
	onConfirm: () => Promise<void>;
}

export function useAdminConfirm() {
	const [state, setState] = useState<{
		open: boolean;
		title: string;
		description: string;
		variant: "default" | "destructive";
		requireInput?: string;
		errorFallback: string;
		action: (() => Promise<void>) | null;
	}>({
		open: false,
		title: "",
		description: "",
		variant: "default",
		errorFallback: "操作失败",
		action: null,
	});
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const openConfirm = useCallback((req: ConfirmRequest) => {
		setError(null);
		setState({
			open: true,
			title: req.title,
			description: req.description,
			variant: req.variant ?? "destructive",
			requireInput: req.requireInput,
			errorFallback: req.errorFallback ?? "操作失败",
			action: req.onConfirm,
		});
	}, []);

	const onOpenChange = useCallback((open: boolean) => {
		setState((prev) => ({ ...prev, open }));
		if (!open) setError(null);
	}, []);

	const onConfirm = useCallback(async () => {
		if (!state.action) return;
		setLoading(true);
		setError(null);
		try {
			await state.action();
			setState((prev) => ({ ...prev, open: false }));
		} catch (err) {
			setError(extractErrorMessage(err, state.errorFallback));
		} finally {
			setLoading(false);
		}
	}, [state.action, state.errorFallback]);

	return {
		openConfirm,
		loading,
		error,
		dialogProps: {
			open: state.open,
			onOpenChange,
			title: state.title,
			description: state.description,
			variant: state.variant,
			requireInput: state.requireInput,
			loading,
			error,
			onConfirm,
		},
	};
}

export function useDialogMutation() {
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const clearError = useCallback(() => setError(null), []);

	const run = useCallback(async (fn: () => Promise<void>, fallbackError: string) => {
		setLoading(true);
		setError(null);
		try {
			await fn();
			return true;
		} catch (err) {
			setError(extractErrorMessage(err, fallbackError));
			return false;
		} finally {
			setLoading(false);
		}
	}, []);

	return { loading, error, setError, clearError, run };
}
