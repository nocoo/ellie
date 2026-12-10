// @vitest-environment happy-dom
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
	useAdminConfirm,
	useAdminList,
	useDialogMutation,
} from "@/viewmodels/admin/use-admin-crud";

describe("useAdminList", () => {
	it("fetches page 1 on mount, tracks pagination, and refreshes current page", async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValueOnce({
				data: [{ id: 1 }, { id: 2 }],
				meta: { page: 1, pages: 3, total: 50, limit: 20 },
			})
			.mockResolvedValueOnce({
				data: [{ id: 3 }],
				meta: { page: 2, pages: 3, total: 50, limit: 20 },
			})
			.mockResolvedValueOnce({
				data: [{ id: 4 }],
				meta: { page: 2, pages: 3, total: 49, limit: 20 },
			});

		const { result } = renderHook(() => useAdminList(fetcher));
		await waitFor(() => expect(result.current.loading).toBe(false));

		expect(fetcher).toHaveBeenCalledWith(1, 20);
		expect(result.current.data).toEqual([{ id: 1 }, { id: 2 }]);
		expect(result.current.pagination).toEqual({ page: 1, pages: 3, total: 50, limit: 20 });

		await act(async () => {
			await result.current.fetchPage(2);
		});
		expect(fetcher).toHaveBeenLastCalledWith(2, 20);
		expect(result.current.pagination.page).toBe(2);

		await act(async () => {
			await result.current.refresh();
		});
		expect(fetcher).toHaveBeenLastCalledWith(2, 20);
		expect(result.current.data).toEqual([{ id: 4 }]);
	});

	it("handles errors, clears selection when configured, and ignores stale responses", async () => {
		let resolveSlow!: (v: { data: number[]; meta?: Record<string, number> }) => void;
		const slowPromise = new Promise<{ data: number[]; meta?: Record<string, number> }>((r) => {
			resolveSlow = r;
		});
		const fetcher = vi
			.fn()
			.mockReturnValueOnce(slowPromise)
			.mockRejectedValueOnce(new Error("boom"))
			.mockResolvedValueOnce({ data: [9] });

		const { result } = renderHook(() =>
			useAdminList(fetcher, { limit: 10, clearSelectionOnFetch: true, errorFallback: "加载失败" }),
		);

		act(() => {
			result.current.setSelectedIds(new Set([1, 2]));
		});
		expect(result.current.selectedIds.size).toBe(2);

		await act(async () => {
			await result.current.fetchPage(2);
		});
		expect(result.current.error).toBe("boom");
		expect(result.current.data).toEqual([]);
		expect(result.current.selectedIds.size).toBe(0);

		// Late resolution of first request must not clobber state.
		await act(async () => {
			resolveSlow({ data: [99], meta: { page: 1, pages: 1, total: 1, limit: 10 } });
			await slowPromise;
		});
		expect(result.current.data).toEqual([]);

		// Successful fetch with omitted meta uses defaults.
		await act(async () => {
			await result.current.fetchPage(1);
		});
		expect(result.current.data).toEqual([9]);
		expect(result.current.pagination).toEqual({ page: 1, pages: 0, total: 0, limit: 10 });

		act(() => {
			result.current.setSelectedIds(new Set([9]));
			result.current.clearSelection();
		});
		expect(result.current.selectedIds.size).toBe(0);
	});

	it("ignores stale rejections from superseded requests", async () => {
		let rejectSlow!: (err: Error) => void;
		const slowPromise = new Promise<{ data: number[] }>((_, rej) => {
			rejectSlow = rej;
		});
		const fetcher = vi
			.fn()
			.mockReturnValueOnce(slowPromise)
			.mockResolvedValueOnce({ data: [42], meta: { page: 1, pages: 1, total: 1, limit: 20 } });

		const { result } = renderHook(() => useAdminList(fetcher));
		await act(async () => {
			await result.current.fetchPage(1);
		});
		expect(result.current.data).toEqual([42]);

		await act(async () => {
			rejectSlow(new Error("stale fail"));
			await slowPromise.catch(() => {});
		});
		expect(result.current.error).toBeNull();
		expect(result.current.data).toEqual([42]);
	});
});

describe("useAdminConfirm", () => {
	it("opens, succeeds, closes, and surfaces errors on failure", async () => {
		const { result } = renderHook(() => useAdminConfirm());

		// No-op when confirming without an active action.
		await act(async () => {
			await result.current.dialogProps.onConfirm();
		});
		expect(result.current.dialogProps.open).toBe(false);

		const okAction = vi.fn().mockResolvedValue(undefined);
		act(() => {
			result.current.openConfirm({
				title: "删除",
				description: "确定？",
				requireInput: "ok",
				onConfirm: okAction,
			});
		});
		expect(result.current.dialogProps.open).toBe(true);
		expect(result.current.dialogProps.variant).toBe("destructive");
		expect(result.current.dialogProps.requireInput).toBe("ok");

		await act(async () => {
			await result.current.dialogProps.onConfirm();
		});
		expect(okAction).toHaveBeenCalledTimes(1);
		expect(result.current.dialogProps.open).toBe(false);

		const failAction = vi.fn().mockRejectedValue(new Error("forbidden"));
		act(() => {
			result.current.openConfirm({
				title: "删除",
				description: "确定？",
				variant: "default",
				errorFallback: "删除失败",
				onConfirm: failAction,
			});
		});
		await act(async () => {
			await result.current.dialogProps.onConfirm();
		});
		expect(result.current.dialogProps.open).toBe(true);
		expect(result.current.error).toBe("forbidden");

		act(() => {
			result.current.dialogProps.onOpenChange(false);
		});
		expect(result.current.dialogProps.open).toBe(false);
		expect(result.current.error).toBeNull();

		act(() => {
			result.current.dialogProps.onOpenChange(true);
		});
		expect(result.current.dialogProps.open).toBe(true);
	});
});

describe("useDialogMutation", () => {
	it("returns true on success and captures error message on failure", async () => {
		const { result } = renderHook(() => useDialogMutation());

		let ok = false;
		await act(async () => {
			ok = await result.current.run(async () => {}, "fallback");
		});
		expect(ok).toBe(true);
		expect(result.current.loading).toBe(false);
		expect(result.current.error).toBeNull();

		await act(async () => {
			ok = await result.current.run(async () => {
				throw new Error("save failed");
			}, "fallback");
		});
		expect(ok).toBe(false);
		expect(result.current.error).toBe("save failed");

		act(() => {
			result.current.clearError();
		});
		expect(result.current.error).toBeNull();
	});
});
