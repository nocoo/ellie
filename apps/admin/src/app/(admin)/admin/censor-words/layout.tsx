import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "敏感词管理" };

export default function Layout({ children }: { children: ReactNode }) {
	return children;
}
