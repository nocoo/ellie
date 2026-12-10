import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { list as listUsers } from "../../../../src/handlers/admin/user";
import { createAdminRequest } from "../../../helpers";
import { readingFixture } from "../../lib/cache/thread-cache-fixture";

let fixture: ReturnType<typeof readingFixture>;

beforeEach(() => {
	fixture = readingFixture();
	fixture.insert("messages", {
		sender_id: 10,
		sender_name: "alice",
		receiver_id: 20,
		receiver_name: "bob",
		content: "Counted message",
		created_at: 1,
	});
});

afterEach(() => {
	vi.restoreAllMocks();
	fixture.close();
});

describe("Admin user list count budget", () => {
	it("does not query message or attachment counts and does not replace them with false zeroes", async () => {
		const prepare = fixture.env.DB.prepare.bind(fixture.env.DB);
		vi.spyOn(fixture.env.DB, "prepare").mockImplementation((sql) => {
			if (/FROM (messages|attachments)\b/i.test(sql)) throw new Error("Unnecessary count query");
			return prepare(sql);
		});
		const res = await listUsers(
			createAdminRequest("GET", "/api/admin/users?limit=20&page=1"),
			fixture.env,
		);
		expect(res.status).toBe(200);
		const body = (await res.json()) as { data: Record<string, unknown>[] };
		expect(body.data).toHaveLength(5);
		for (const user of body.data) {
			expect(user).not.toHaveProperty("messagesCount");
			expect(user).not.toHaveProperty("attachmentsCount");
		}
		expect(fixture.calls).toHaveLength(2);
		expect(fixture.env.KV.get).not.toHaveBeenCalled();
		expect(fixture.env.KV.put).not.toHaveBeenCalled();
	});

	it("still rejects an unconfirmed user page rather than returning an empty list", async () => {
		fixture.state.queryError = true;
		await expect(
			listUsers(createAdminRequest("GET", "/api/admin/users?limit=20&page=1"), fixture.env),
		).rejects.toThrow();
		fixture.state.queryError = false;
		const res = await listUsers(
			createAdminRequest("GET", "/api/admin/users?limit=20&page=1"),
			fixture.env,
		);
		const body = (await res.json()) as { data: unknown[] };
		expect(body.data).toHaveLength(5);
	});
});
