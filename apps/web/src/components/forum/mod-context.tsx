"use client";

import { createContext, type ReactNode, useContext } from "react";

export interface ModContextValue {
	canModerate: boolean;
	forumId: number;
	threadId: number;
}

const ModContext = createContext<ModContextValue | null>(null);

interface ModProviderProps extends ModContextValue {
	children: ReactNode;
}

export function ModProvider({ children, canModerate, forumId, threadId }: ModProviderProps) {
	return (
		<ModContext.Provider value={{ canModerate, forumId, threadId }}>{children}</ModContext.Provider>
	);
}

export function useModContext(): ModContextValue | null {
	return useContext(ModContext);
}
