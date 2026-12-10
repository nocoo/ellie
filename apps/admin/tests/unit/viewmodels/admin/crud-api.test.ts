import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-client", () => ({
	apiClient: {
		get: vi.fn(),
		getList: vi.fn(),
		post: vi.fn(),
		patch: vi.fn(),
		put: vi.fn(),
		delete: vi.fn(),
	},
}));

import { apiClient } from "@/lib/api-client";
import { batchDeleteAttachments, deleteAttachment } from "@/viewmodels/admin/attachments";
import {
	batchDeleteCensorWords,
	createCensorWord,
	deleteCensorWord,
	updateCensorWord,
} from "@/viewmodels/admin/censor-words";
import { deletePost, fetchPosts, updatePost } from "@/viewmodels/admin/posts";

const mockGetList = apiClient.getList as ReturnType<typeof vi.fn>;
const mockPost = apiClient.post as ReturnType<typeof vi.fn>;
const mockPatch = apiClient.patch as ReturnType<typeof vi.fn>;
const mockDelete = apiClient.delete as ReturnType<typeof vi.fn>;

beforeEach(() => vi.clearAllMocks());

describe("censor-words API", () => {
	it("createCensorWord calls post", async () => {
		mockPost.mockResolvedValue({ data: { id: 1, find: "bad" } });
		const word = await createCensorWord({ find: "bad" });
		expect(mockPost).toHaveBeenCalledWith("/api/admin/censor-words", { find: "bad" });
		expect(word.find).toBe("bad");
	});

	it("updateCensorWord calls patch", async () => {
		mockPatch.mockResolvedValue({ data: { id: 1 } });
		await updateCensorWord(1, { replacement: "***" });
		expect(mockPatch).toHaveBeenCalledWith("/api/admin/censor-words/1", { replacement: "***" });
	});

	it("deleteCensorWord calls delete", async () => {
		mockDelete.mockResolvedValue({ data: undefined });
		await deleteCensorWord(1);
		expect(mockDelete).toHaveBeenCalledWith("/api/admin/censor-words/1");
	});

	it("batchDeleteCensorWords calls post", async () => {
		mockPost.mockResolvedValue({ data: { affected: 2 } });
		const r = await batchDeleteCensorWords([1, 2]);
		expect(mockPost).toHaveBeenCalledWith("/api/admin/censor-words/batch-delete", { ids: [1, 2] });
		expect(r.affected).toBe(2);
	});
});

describe("attachments API", () => {
	it("deleteAttachment calls delete", async () => {
		mockDelete.mockResolvedValue({ data: { deleted: true } });
		const r = await deleteAttachment(1);
		expect(r.deleted).toBe(true);
	});

	it("batchDeleteAttachments calls post", async () => {
		mockPost.mockResolvedValue({ data: { affected: 2 } });
		const r = await batchDeleteAttachments([1, 2]);
		expect(r.affected).toBe(2);
	});
});

describe("posts API", () => {
	it("fetchPosts calls getList", async () => {
		mockGetList.mockResolvedValue({ data: [], meta: {} });
		await fetchPosts({ threadId: 1, page: 1 });
		expect(mockGetList).toHaveBeenCalled();
	});

	it("updatePost calls patch", async () => {
		mockPatch.mockResolvedValue({ data: { id: 1, content: "updated" } });
		const p = await updatePost(1, { content: "updated" });
		expect(p.content).toBe("updated");
	});

	it("deletePost calls delete", async () => {
		mockDelete.mockResolvedValue({ data: { deleted: true } });
		const r = await deletePost(1);
		expect(r.deleted).toBe(true);
	});
});
