// @vitest-environment happy-dom

import { VERSION_DISPLAY } from "@ellie/types";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
	useSearchParams: () => mockSearchParams,
}));

vi.mock("@/app/login/actions", () => ({
	signInWithGoogle: vi.fn(),
}));

vi.mock("@/components/layout/header-actions", () => ({
	HeaderActions: () => <div data-testid="header-actions" />,
}));

import LoginPage from "@/app/login/page";

describe("Admin LoginPage", () => {
	afterEach(() => {
		cleanup();
		mockSearchParams = new URLSearchParams();
	});

	it("renders Basalt LoginScreen and LoginBadge with Ellie branding", () => {
		const { container } = render(<LoginPage />);

		const screenRoot = container.querySelector('[data-slot="login-screen"]');
		expect(screenRoot).not.toBeNull();
		expect(screenRoot?.className).toContain("admin-campus");

		expect(screen.getByTestId("header-actions")).toBeTruthy();
		expect(screen.getByText("Ellie 管理后台")).toBeTruthy();
		expect(screen.getByText("ADMIN")).toBeTruthy();
		expect(screen.getByText(`ID ${VERSION_DISPLAY}`)).toBeTruthy();
		expect(screen.getByRole("heading", { name: "管理控制台" })).toBeTruthy();
		expect(screen.getByText("登录以管理论坛")).toBeTruthy();
		expect(screen.getByAltText("Ellie")).toBeTruthy();
		expect(screen.getByRole("button", { name: "使用 Google 登录" })).toBeTruthy();
		expect(screen.queryByText("仅授权管理员可访问。")).toBeNull();
		expect(screen.queryByText("安全认证")).toBeNull();
		expect(screen.getByText("Google OAuth")).toBeTruthy();
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("renders access denied error when error=AccessDenied", () => {
		mockSearchParams = new URLSearchParams("error=AccessDenied");
		render(<LoginPage />);

		const alert = screen.getByRole("alert");
		expect(alert.textContent).toContain("您的账号无权访问此应用。");
	});

	it("renders generic error for other error codes", () => {
		mockSearchParams = new URLSearchParams("error=Configuration");
		render(<LoginPage />);

		const alert = screen.getByRole("alert");
		expect(alert.textContent).toContain("登录失败，请重试。");
	});
});
