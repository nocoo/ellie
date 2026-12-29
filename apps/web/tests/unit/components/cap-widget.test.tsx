// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const widgetModuleMock = vi.fn();
vi.mock("@cap.js/widget", () => {
	widgetModuleMock();
	return {};
});

import { CapWidget } from "@/components/cap-widget";

afterEach(() => {
	cleanup();
	widgetModuleMock.mockClear();
});

describe("CapWidget lazy activation", () => {
	it("defers loading @cap.js/widget and rendering cap-widget while inactive", () => {
		const { container } = render(<CapWidget apiEndpoint="/api/v1/cap/" active={false} />);

		expect(screen.getByRole("button", { name: "点击验证" })).toBeTruthy();
		expect(container.querySelector("cap-widget")).toBeNull();
		expect(widgetModuleMock).not.toHaveBeenCalled();
	});

	it("activates and mounts cap-widget when the placeholder button is clicked", async () => {
		const onActivate = vi.fn();
		const { container } = render(
			<CapWidget apiEndpoint="/api/v1/cap/" active={false} onActivate={onActivate} />,
		);

		fireEvent.click(screen.getByRole("button", { name: "点击验证" }));
		expect(onActivate).toHaveBeenCalledOnce();

		await waitFor(() => {
			expect(container.querySelector("cap-widget")).not.toBeNull();
		});
		expect(widgetModuleMock).toHaveBeenCalled();
	});

	it("loads and mounts cap-widget immediately when active is true (default)", async () => {
		const { container } = render(<CapWidget apiEndpoint="/api/v1/cap/" />);

		await waitFor(() => {
			expect(container.querySelector("cap-widget")?.getAttribute("data-cap-api-endpoint")).toBe(
				"/api/v1/cap/",
			);
		});
	});
});
