import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "KV 缓存监控" };

export default function Layout({ children }: { children: ReactNode }) {
	return children;
}
