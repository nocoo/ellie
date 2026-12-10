export function stripHtmlTags(html: string): string {
	return html.replace(/<[^>]*>/g, "");
}

export function buildQuoteSnippet(content: string, maxLength = 200): string {
	const plainText = stripHtmlTags(content);
	if (plainText.length <= maxLength) return plainText;
	return `${plainText.slice(0, maxLength)}...`;
}
