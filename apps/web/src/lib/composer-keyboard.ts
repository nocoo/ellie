import { isImeComposing } from "@ellie/shared";

export function handleSubmitShortcut(event: KeyboardEvent, submit: () => void): boolean {
	if (
		event.key !== "Enter" ||
		(!event.ctrlKey && !event.metaKey) ||
		event.altKey ||
		event.shiftKey ||
		isImeComposing(event)
	) {
		return false;
	}

	event.preventDefault();
	event.stopPropagation();
	if (!event.repeat) submit();
	return true;
}
