// @vitest-environment happy-dom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockGet = vi.fn();
const mockPost = vi.fn();

vi.mock("@/lib/api-client", () => ({
	apiClient: {
		get: (...args: unknown[]) => mockGet(...args),
		post: (...args: unknown[]) => mockPost(...args),
	},
}));

import { ForumToastProvider } from "@/components/forum/forum-toast";
import { MOD_ACTION_CONFIG, useUserModActions } from "@/viewmodels/forum/use-user-mod-actions";

function wrapper({ children }: { children: ReactNode }) {
	return createElement(ForumToastProvider, null, children);
}

describe("useUserModActions", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	afterEach(() => {
		cleanup();
	});

	it("exposes descriptions and endpoints for all 5 moderation actions", () => {
		for (const key of ["mute", "unmute", "ban", "unban", "nuke"] as const) {
			expect(MOD_ACTION_CONFIG[key].description("alice")).toContain("alice");
			expect(MOD_ACTION_CONFIG[key].endpoint(7)).toBe(`/api/v1/moderation/users/7/${key}`);
		}
	});

	it("skips fetching when disabled and fetches status when enabled", async () => {
		mockGet.mockResolvedValue({ data: { status: 0 } });
		const { result, rerender } = renderHook(
			({ enabled }) => useUserModActions({ userId: 10, enabled }),
			{ initialProps: { enabled: false }, wrapper },
		);

		expect(mockGet).not.toHaveBeenCalled();
		await act(async () => {
			await result.current.fetchUserStatus();
		});
		expect(mockGet).not.toHaveBeenCalled();

		rerender({ enabled: true });
		await waitFor(() => expect(result.current.userStatus).toBe(0));
		expect(mockGet).toHaveBeenCalledWith("/api/v1/moderation/users/10/status");
	});

	it("executes action, refetches status, and handles onAfterSuccess returning false", async () => {
		mockGet
			.mockResolvedValueOnce({ data: { status: 0 } })
			.mockResolvedValueOnce({ data: { status: -2 } });
		mockPost.mockResolvedValue({ data: {} });
		const onAfterSuccess = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);

		const { result } = renderHook(
			() => useUserModActions({ userId: 12, enabled: true, onAfterSuccess }),
			{ wrapper },
		);
		await waitFor(() => expect(result.current.userStatus).toBe(0));

		// No-op when no action selected.
		await act(async () => {
			await result.current.executeModAction();
		});
		expect(mockPost).not.toHaveBeenCalled();

		act(() => {
			result.current.selectAction("mute");
		});
		await act(async () => {
			await result.current.executeModAction();
		});
		expect(mockPost).toHaveBeenCalledWith("/api/v1/moderation/users/12/mute", {});
		expect(onAfterSuccess).toHaveBeenCalledWith("mute");
		await waitFor(() => expect(result.current.userStatus).toBe(-2));

		// Returning false from onAfterSuccess skips status refetch (e.g. nuke redirect).
		const getCallsBefore = mockGet.mock.calls.length;
		act(() => {
			result.current.selectAction("nuke");
		});
		await act(async () => {
			await result.current.executeModAction();
		});
		expect(mockGet).toHaveBeenCalledTimes(getCallsBefore);
	});

	it("surfaces status fetch errors and action execution errors", async () => {
		mockGet.mockRejectedValueOnce(new Error("net")).mockResolvedValueOnce({ data: { status: 0 } });
		mockPost.mockRejectedValueOnce(new Error("denied")).mockRejectedValueOnce("raw-err");

		const { result } = renderHook(() => useUserModActions({ userId: 15, enabled: true }), {
			wrapper,
		});
		await waitFor(() => expect(result.current.statusError).toBe("管理状态加载失败"));

		await act(async () => {
			await result.current.fetchUserStatus();
		});
		expect(result.current.userStatus).toBe(0);
		expect(result.current.statusError).toBeNull();

		act(() => {
			result.current.selectAction("ban");
		});
		await act(async () => {
			await result.current.executeModAction();
		});
		expect(result.current.modActionMessage).toEqual({
			type: "error",
			text: "封禁用户失败: denied",
		});

		await act(async () => {
			await result.current.executeModAction();
		});
		expect(result.current.modActionMessage).toEqual({
			type: "error",
			text: "封禁用户失败: 请稍后重试",
		});
	});

	it("ignores stale status responses after userId changes", async () => {
		let resolveFirst!: (v: { data: { status: number } }) => void;
		let rejectSecond!: (e: Error) => void;
		mockGet
			.mockReturnValueOnce(
				new Promise((r) => {
					resolveFirst = r;
				}),
			)
			.mockReturnValueOnce(
				new Promise((_, rej) => {
					rejectSecond = rej;
				}),
			)
			.mockResolvedValueOnce({ data: { status: -1 } });

		const { result, rerender } = renderHook(
			({ userId }) => useUserModActions({ userId, enabled: true }),
			{ initialProps: { userId: 1 }, wrapper },
		);

		rerender({ userId: 2 });
		rerender({ userId: 3 });
		await waitFor(() => expect(result.current.userStatus).toBe(-1));

		await act(async () => {
			resolveFirst({ data: { status: 0 } });
			rejectSecond(new Error("stale"));
		});
		expect(result.current.userStatus).toBe(-1);
		expect(result.current.statusError).toBeNull();
	});
});
