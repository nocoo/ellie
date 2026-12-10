// @vitest-environment happy-dom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/viewmodels/admin/users", () => ({
	batchSetStatus: vi.fn().mockResolvedValue({}),
	updateUser: vi.fn().mockResolvedValue({}),
	purgeUser: vi.fn().mockResolvedValue({}),
}));

import { useUsersAdmin } from "@/viewmodels/admin/use-users-admin";
import type { User } from "@/viewmodels/admin/users";
import { batchSetStatus, purgeUser, updateUser } from "@/viewmodels/admin/users";

const mockBatchSetStatus = batchSetStatus as ReturnType<typeof vi.fn>;
const mockUpdateUser = updateUser as ReturnType<typeof vi.fn>;
const mockPurgeUser = purgeUser as ReturnType<typeof vi.fn>;

const MOCK_USER: User = {
	id: 1,
	username: "alice",
	email: "alice@test.com",
	role: 0,
	status: 0,
	credits: 100,
	threads: 5,
	posts: 20,
	regDate: 1700000000,
	lastLogin: 1700001000,
	avatarPath: "",
};

function mockFetchSuccess(data: User[] = [MOCK_USER], meta = {}) {
	const response = {
		data,
		meta: { page: 1, pages: 1, total: data.length, limit: 20, ...meta },
	};
	global.fetch = vi.fn().mockResolvedValue({ json: () => Promise.resolve(response) });
}

function mockFetchFailure() {
	global.fetch = vi.fn().mockRejectedValue(new Error("Network error"));
}

const lastFetchUrl = () => (global.fetch as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0];

async function mountHook(opts?: Parameters<typeof useUsersAdmin>[0]) {
	const hook = renderHook(() => useUsersAdmin(opts));
	await waitFor(() => expect(hook.result.current.state.loading).toBe(false), { interval: 5 });
	return hook;
}

beforeEach(() => {
	vi.clearAllMocks();
	mockFetchSuccess();
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("useUsersAdmin", () => {
	it("fetches data on mount, respects initialPageSize, and sets empty data on failure", async () => {
		const { result } = await mountHook();
		expect(result.current.state.data).toHaveLength(1);
		expect(result.current.state.data[0].username).toBe("alice");
		expect(result.current.state.pagination.total).toBe(1);

		mockFetchSuccess();
		await mountHook({ initialPageSize: 50 });
		expect((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain("limit=50");

		mockFetchFailure();
		const { result: failed } = await mountHook();
		expect(failed.current.state.data).toEqual([]);
	});

	it("handles page change, filter change, and clearing basic + advanced filters", async () => {
		mockFetchSuccess([MOCK_USER], { page: 1, pages: 3 });
		const { result } = await mountHook({ initialFilters: { search: "alice" } });
		expect(result.current.state.filters.search).toBe("alice");

		mockFetchSuccess([{ ...MOCK_USER, id: 2 }], { page: 2, pages: 3 });
		await act(async () => {
			await result.current.actions.fetchData(2);
		});
		await waitFor(() => expect(result.current.state.loading).toBe(false), { interval: 5 });
		expect(lastFetchUrl()).toContain("page=2");

		act(() => {
			result.current.actions.handleFilterChange("search", "bob");
			result.current.actions.handleFilterChange("regDateMin", "2026-01-01");
			result.current.actions.handleFilterChange("threadsMax", "100");
			result.current.actions.handleFilterChange("creditsMin", "0");
		});
		await waitFor(() => expect(result.current.state.filters.search).toBe("bob"), { interval: 5 });
		expect(result.current.state.filters.regDateMin).toBe("2026-01-01");
		expect(result.current.state.filters.threadsMax).toBe("100");
		expect(result.current.state.filters.creditsMin).toBe("0");

		act(() => result.current.actions.handleClearFilters());
		expect(result.current.state.filters.search).toBe("");
		expect(result.current.state.filters.regDateMin).toBe("");
		expect(result.current.state.filters.threadsMax).toBe("");
		expect(result.current.state.filters.creditsMin).toBe("");
	});

	it("opens, closes, and saves edit dialog", async () => {
		const { result } = await mountHook();
		act(() => result.current.actions.openEditDialog(MOCK_USER));
		expect(result.current.state.editUser).toEqual(MOCK_USER);

		act(() => result.current.actions.closeEditDialog());
		expect(result.current.state.editUser).toBeNull();

		act(() => result.current.actions.openEditDialog(MOCK_USER));
		await act(async () => {
			await result.current.actions.handleEditSave(1, { role: 1 });
		});
		expect(mockUpdateUser).toHaveBeenCalledWith(1, { role: 1 });
		expect(result.current.state.editUser).toBeNull();
	});

	describe("batch status actions", () => {
		it.each([
			["ban", [1, 2], -1],
			["activate", [3], 0],
		] as const)("confirms batch %s before mutating status", async (action, ids, status) => {
			const { result } = await mountHook();
			act(() => result.current.actions.setSelectedIds(new Set(ids)));
			await act(async () => {
				await result.current.actions.handleBatchAction(action);
			});
			expect(mockBatchSetStatus).not.toHaveBeenCalled();
			expect(result.current.state.statusBatch).toEqual({ ids: [...ids], status });

			await act(async () => {
				await result.current.actions.handleStatusBatchConfirm();
			});
			expect(mockBatchSetStatus).toHaveBeenCalledWith([...ids], status);
			expect(result.current.state.selectedIds.size).toBe(0);
		});

		it("keeps failed batch status selected and blocks closing/repeating while pending", async () => {
			const { result } = await mountHook();
			act(() => result.current.actions.setSelectedIds(new Set([1, 2])));
			await act(async () => result.current.actions.handleBatchAction("ban"));

			let rejectRequest!: (error: Error) => void;
			mockBatchSetStatus.mockImplementationOnce(
				() =>
					new Promise((_resolve, reject) => {
						rejectRequest = reject;
					}),
			);
			let pending!: Promise<void>;
			act(() => {
				pending = result.current.actions.handleStatusBatchConfirm();
			});
			expect(result.current.state.statusBatchLoading).toBe(true);
			act(() => result.current.actions.closeStatusBatchDialog());
			await act(async () => result.current.actions.handleStatusBatchConfirm());
			expect(result.current.state.statusBatch).toEqual({ ids: [1, 2], status: -1 });
			expect(mockBatchSetStatus).toHaveBeenCalledTimes(1);

			await act(async () => {
				rejectRequest(new Error("Temporary failure"));
				await pending;
			});
			expect(result.current.state.statusBatchError).toBe("Temporary failure");
			expect(result.current.state.selectedIds).toEqual(new Set([1, 2]));
			expect(result.current.state.statusBatchLoading).toBe(false);

			await act(async () => result.current.actions.handleStatusBatchConfirm());
			expect(mockBatchSetStatus).toHaveBeenCalledTimes(2);
			expect(result.current.state.statusBatch).toBeNull();
			expect(result.current.state.selectedIds.size).toBe(0);
		});

		it("cancels confirmation and ignores empty selection without mutating", async () => {
			const { result } = await mountHook();
			await act(async () => result.current.actions.handleBatchAction("ban"));
			expect(mockBatchSetStatus).not.toHaveBeenCalled();

			act(() => result.current.actions.setSelectedIds(new Set([1])));
			await act(async () => result.current.actions.handleBatchAction("ban"));
			act(() => result.current.actions.closeStatusBatchDialog());
			await act(async () => result.current.actions.handleStatusBatchConfirm());
			expect(mockBatchSetStatus).not.toHaveBeenCalled();
			expect(result.current.state.selectedIds).toEqual(new Set([1]));
		});
	});

	describe("batch purge", () => {
		it("opens/closes confirm dialog without calling purgeUser and rejects empty confirm", async () => {
			const { result } = await mountHook();
			await act(async () => result.current.actions.handlePurgeBatchConfirm());
			expect(mockPurgeUser).not.toHaveBeenCalled();
			expect(result.current.state.purgeBatchError).toBe("未选择任何用户");

			act(() => result.current.actions.setSelectedIds(new Set([1, 2])));
			await act(async () => result.current.actions.handleBatchAction("purge"));
			expect(result.current.state.purgeBatchOpen).toBe(true);
			expect(result.current.state.purgeBatchSummary).toBeNull();
			expect(mockPurgeUser).not.toHaveBeenCalled();

			act(() => result.current.actions.closePurgeBatchDialog());
			expect(result.current.state.purgeBatchOpen).toBe(false);
		});

		it("purges selected ids serially, surfaces summary, clears selection, and dismisses banner", async () => {
			mockPurgeUser.mockResolvedValue({});
			const { result } = await mountHook();
			act(() => result.current.actions.setSelectedIds(new Set([10, 20])));
			await act(async () => result.current.actions.handleBatchAction("purge"));
			await act(async () => result.current.actions.handlePurgeBatchConfirm());

			expect(mockPurgeUser).toHaveBeenCalledTimes(2);
			expect(mockPurgeUser).toHaveBeenNthCalledWith(1, 10);
			expect(mockPurgeUser).toHaveBeenNthCalledWith(2, 20);
			expect(result.current.state.purgeBatchSummary).toEqual({
				succeeded: [10, 20],
				failed: [],
			});
			expect(result.current.state.purgeBatchOpen).toBe(false);
			expect(result.current.state.selectedIds.size).toBe(0);

			act(() => result.current.actions.clearPurgeBatchSummary());
			expect(result.current.state.purgeBatchSummary).toBeNull();
		});

		it("captures per-id failures into summary without silent drop", async () => {
			mockPurgeUser.mockImplementation(async (id: number) => {
				if (id === 2) throw new Error("nope");
			});
			const { result } = await mountHook();
			act(() => result.current.actions.setSelectedIds(new Set([1, 2, 3])));
			await act(async () => result.current.actions.handleBatchAction("purge"));
			await act(async () => result.current.actions.handlePurgeBatchConfirm());

			expect(result.current.state.purgeBatchSummary).toEqual({
				succeeded: [1, 3],
				failed: [{ id: 2, error: "nope" }],
			});
		});
	});

	describe("IP filters", () => {
		it("encodes regIp/lastIp into URL, updates on filter change, and drops when cleared", async () => {
			const { result } = await mountHook({
				initialFilters: { regIp: "1.2.3.4", lastIp: "::1" },
			});
			expect(lastFetchUrl()).toContain("regIp=1.2.3.4");
			expect(lastFetchUrl()).toContain("lastIp=%3A%3A1");

			(global.fetch as ReturnType<typeof vi.fn>).mockClear();
			await act(async () => result.current.actions.handleFilterChange("regIp", "10.0.0.1"));
			await waitFor(() => expect(result.current.state.filters.regIp).toBe("10.0.0.1"), {
				interval: 5,
			});
			expect(lastFetchUrl()).toContain("regIp=10.0.0.1");

			await act(async () => result.current.actions.handleFilterChange("regIp", ""));
			await waitFor(() => expect(result.current.state.filters.regIp).toBe(""), { interval: 5 });
			expect(lastFetchUrl()).not.toContain("regIp=");
		});
	});

	describe("detail dialog", () => {
		it("openDetail and closeDetail preserve filters, pagination, and selection without re-fetching", async () => {
			mockFetchSuccess([MOCK_USER], { page: 1, pages: 3 });
			const { result } = await mountHook({ initialFilters: { search: "alice" } });

			mockFetchSuccess([{ ...MOCK_USER, id: 2 }], { page: 2, pages: 3 });
			await act(async () => {
				await result.current.actions.fetchData(2);
			});
			act(() => result.current.actions.setSelectedIds(new Set([1, 2])));

			const beforeFilters = result.current.state.filters;
			const beforePage = result.current.state.pagination.page;
			const beforeSelected = result.current.state.selectedIds;

			(global.fetch as ReturnType<typeof vi.fn>).mockClear();
			act(() => result.current.actions.openDetail(42));
			expect(result.current.state.detailUserId).toBe(42);
			expect(global.fetch).not.toHaveBeenCalled();
			expect(result.current.state.filters).toBe(beforeFilters);
			expect(result.current.state.pagination.page).toBe(beforePage);
			expect(result.current.state.selectedIds).toBe(beforeSelected);

			act(() => result.current.actions.closeDetail());
			expect(result.current.state.detailUserId).toBeNull();
			expect(global.fetch).not.toHaveBeenCalled();
			expect(result.current.state.filters).toBe(beforeFilters);
			expect(result.current.state.pagination.page).toBe(beforePage);
			expect(result.current.state.selectedIds).toBe(beforeSelected);
		});

		it("dialog IP search swaps IP filter key and closes dialog", async () => {
			const { result } = await mountHook({ initialFilters: { regIp: "1.1.1.1" } });
			act(() => result.current.actions.openDetail(7));
			expect(result.current.state.detailUserId).toBe(7);

			await act(async () => {
				result.current.actions.handleFilterChange("regIp", "");
				result.current.actions.handleFilterChange("lastIp", "");
				result.current.actions.handleFilterChange("lastIp", "9.9.9.9");
				result.current.actions.closeDetail();
			});
			await waitFor(() => expect(result.current.state.filters.lastIp).toBe("9.9.9.9"), {
				interval: 5,
			});
			expect(result.current.state.filters.regIp).toBe("");
			expect(result.current.state.detailUserId).toBeNull();
			expect(lastFetchUrl()).toContain("lastIp=9.9.9.9");
			expect(lastFetchUrl()).not.toContain("regIp=");
		});

		it("reloadCurrentPage re-fetches active page once without touching filters or selection", async () => {
			mockFetchSuccess([MOCK_USER], { page: 1, pages: 3 });
			const { result } = await mountHook({ initialFilters: { search: "alice" } });

			mockFetchSuccess([{ ...MOCK_USER, id: 2 }], { page: 2, pages: 3 });
			await act(async () => {
				await result.current.actions.fetchData(2);
			});
			act(() => result.current.actions.setSelectedIds(new Set([2])));

			const beforeFilters = result.current.state.filters;
			const beforeSelected = result.current.state.selectedIds;
			(global.fetch as ReturnType<typeof vi.fn>).mockClear();

			await act(async () => result.current.actions.reloadCurrentPage());
			expect(global.fetch).toHaveBeenCalledTimes(1);
			expect(lastFetchUrl()).toContain("page=2");
			expect(result.current.state.filters).toBe(beforeFilters);
			expect(result.current.state.selectedIds).toBe(beforeSelected);
		});
	});
});
