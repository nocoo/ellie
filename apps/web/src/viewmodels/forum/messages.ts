import type { BreadcrumbItem } from "@ellie/shared";
import { ApiError, apiClient } from "@/lib/api-client";

export interface MessageListItem {
	id: number;
	senderId: number;
	senderName: string;
	senderAvatarPath: string;
	receiverId: number;
	receiverName: string;
	receiverAvatarPath: string;
	subject: string;
	preview: string;
	isRead: boolean;
	createdAt: number;
}

export interface Message {
	id: number;
	senderId: number;
	senderName: string;
	senderAvatarPath: string;
	receiverId: number;
	receiverName: string;
	receiverAvatarPath: string;
	subject: string;
	content: string;
	isRead: boolean;
	createdAt: number;
}

export interface SendMessagePayload {
	receiverId: number;
	subject?: string;
	content: string;
}

export interface SendMessageResult {
	id: number;
	receiverId: number;
	receiverName: string;
	subject: string;
	createdAt: number;
}

export interface UserSearchResult {
	id: number;
	username: string;
}

export interface SidebarItem {
	value: "inbox" | "outbox";
	label: string;
	icon: "mail" | "send";
}

export interface MessagesListResponse {
	messages: MessageListItem[];
	nextCursor: string | null;
	unreadCount?: number;
}

export const SIDEBAR_ITEMS: SidebarItem[] = [
	{ value: "inbox", label: "收信箱", icon: "mail" },
	{ value: "outbox", label: "发信箱", icon: "send" },
];

export const MESSAGE_BADGE_REFRESH_EVENT = "ellie:messages-changed";

function notifyMailboxActivity(): void {
	if (typeof window !== "undefined") window.dispatchEvent(new Event(MESSAGE_BADGE_REFRESH_EVENT));
}

export async function fetchMessages(
	box: "inbox" | "outbox" = "inbox",
	cursor?: string,
	limit = 20,
): Promise<MessagesListResponse> {
	const params: Record<string, string | number | undefined> = { box, limit };
	if (cursor) params.cursor = cursor;

	const result = await apiClient.get<MessageListItem[]>("/api/v1/messages", params);

	const meta = result.meta as { nextCursor?: string | null; unreadCount?: number };
	notifyMailboxActivity();

	return {
		messages: result.data,
		nextCursor: meta.nextCursor ?? null,
		unreadCount: meta.unreadCount,
	};
}

export async function fetchUnreadCount(): Promise<number> {
	try {
		const result = await apiClient.get<{ count: number }>("/api/v1/messages/unread-count");
		return result.data.count;
	} catch {
		return 0;
	}
}

export async function fetchMessage(id: number): Promise<Message> {
	const result = await apiClient.get<Message>(`/api/v1/messages/${id}`);
	notifyMailboxActivity();
	return result.data;
}

export async function sendMessage(payload: SendMessagePayload): Promise<SendMessageResult> {
	const result = await apiClient.post<SendMessageResult>("/api/v1/messages", payload);
	notifyMailboxActivity();
	return result.data;
}

export async function deleteMessage(id: number): Promise<void> {
	await apiClient.delete(`/api/v1/messages/${id}`);
	notifyMailboxActivity();
}

export async function markAllMessagesRead(): Promise<void> {
	await apiClient.post("/api/v1/messages/mark-all-read", {});
	notifyMailboxActivity();
}

export async function searchUsers(query: string, limit = 10): Promise<UserSearchResult[]> {
	if (!query || query.length < 2) return [];

	try {
		const result = await apiClient.get<UserSearchResult[]>("/api/v1/users/search", {
			q: query,
			limit,
		});
		return result.data;
	} catch (err) {
		// Silently return empty array on error
		if (err instanceof ApiError && err.status === 400) {
			return [];
		}
		throw err;
	}
}

export { ApiError };

export function buildMessagesBreadcrumbs(homeLabel = "同济网论坛"): BreadcrumbItem[] {
	return [{ label: homeLabel, href: "/" }, { label: "站内信" }];
}
