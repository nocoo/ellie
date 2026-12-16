import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "统计计算" };

export default function Layout({ children }: { children: ReactNode }) {
	return children;
}
