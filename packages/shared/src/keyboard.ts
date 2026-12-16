export function isImeComposing(event: { isComposing?: boolean; keyCode?: number }): boolean {
	return Boolean(event.isComposing || event.keyCode === 229);
}
