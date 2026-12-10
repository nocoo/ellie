"use client";

import { createContext, useContext, useEffect, useState } from "react";

interface BreadcrumbOverrideCtx {
	override: string | null;
	setOverride: (label: string | null) => void;
}

const BreadcrumbOverrideContext = createContext<BreadcrumbOverrideCtx>({
	override: null,
	setOverride: () => {},
});

export function BreadcrumbOverrideProvider({ children }: { children: React.ReactNode }) {
	const [override, setOverride] = useState<string | null>(null);
	return (
		<BreadcrumbOverrideContext.Provider value={{ override, setOverride }}>
			{children}
		</BreadcrumbOverrideContext.Provider>
	);
}

export function useBreadcrumbOverrideValue(): string | null {
	return useContext(BreadcrumbOverrideContext).override;
}

export function useBreadcrumbOverride(label: string | null): void {
	const { setOverride } = useContext(BreadcrumbOverrideContext);

	useEffect(() => {
		setOverride(label);
		return () => setOverride(null);
	}, [label, setOverride]);
}
