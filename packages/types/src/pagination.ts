export function encodeGenericCursor<T extends object>(payload: T): string {
	return btoa(JSON.stringify(payload));
}

export function decodeGenericCursor<T extends object>(
	cursor: string,
	validator: (parsed: Partial<T>) => boolean,
): T | null {
	try {
		const json = atob(cursor);
		const parsed: unknown = JSON.parse(json);
		if (typeof parsed !== "object" || parsed === null) {
			return null;
		}
		if (validator(parsed as Partial<T>)) {
			return parsed as T;
		}
		return null;
	} catch {
		return null;
	}
}

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;
