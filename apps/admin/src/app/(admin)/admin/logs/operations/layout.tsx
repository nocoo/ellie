import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "操作日志" };

export default function Layout({ children }: { children: ReactNode }) {
	return children;
}
