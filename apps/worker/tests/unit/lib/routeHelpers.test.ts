import { EMAIL_NOT_VERIFIED_PAYLOAD, UserRole } from "@ellie/types";
import { describe, expect, it, vi } from "vitest";
import { withAuthVerified, withVerifiedEmail } from "../../../src/lib/routeHelpers";
import type { AuthUser } from "../../../src/middleware/auth";
import { createJwtForRole, createMockDb, makeEnv } from "../../helpers";

describe("withAuthVerified", () => {
	function envWithUser(dbUser: { role: number; status: number } | null) {
		const { db } = createMockDb({
			firstResults: { "SELECT role, status FROM users": dbUser },
		});
		return makeEnv({ DB: db });
	}

	it("returns 401 when no Authorization header", async () => {
		const handler = vi.fn(async () => new Response("ok"));
		const res = await withAuthVerified(handler)(
			new Request("https://example.com/api/test"),
			envWithUser(null),
		);
		expect(res.status).toBe(401);
		expect(handler).not.toHaveBeenCalled();
	});

	it("passes DB-verified user and optional ctx to handler", async () => {
		let captured: AuthUser | null = null;
		let capturedCtx: ExecutionContext | undefined;
		const handler = async (
			_req: Request,
			_env: unknown,
			user: AuthUser,
			ctx?: ExecutionContext,
		) => {
			captured = user;
			capturedCtx = ctx;
			return new Response("ok");
		};
		const env = envWithUser({ role: UserRole.Mod, status: 0 });
		const token = await createJwtForRole(UserRole.User, 7);
		const ctx = {} as ExecutionContext;
		const res = await withAuthVerified(handler)(
			new Request("https://example.com/api/test", {
				headers: { Authorization: `Bearer ${token}` },
			}),
			env,
			ctx,
		);
		expect(res.status).toBe(200);
		expect(captured).toEqual({ userId: 7, role: UserRole.Mod });
		expect(capturedCtx).toBe(ctx);
	});
});

describe("withVerifiedEmail", () => {
	function envWithUser(dbUser: { role: number; status: number; email_verified_at: number } | null) {
		const { db } = createMockDb({
			firstResults: {
				"SELECT role, status, email_verified_at FROM users": dbUser,
			},
		});
		return makeEnv({ DB: db });
	}

	it("returns 401 when no Authorization header", async () => {
		const handler = vi.fn(
			async (_req: Request, _env: unknown, _user: AuthUser) => new Response("ok"),
		);
		const wrapped = withVerifiedEmail(handler);
		const res = await wrapped(new Request("https://example.com/api/test"), envWithUser(null));
		expect(res.status).toBe(401);
		expect(handler).not.toHaveBeenCalled();
	});

	it("invokes handler with DB-verified user when email is verified", async () => {
		let captured: AuthUser | null = null;
		const handler = async (_req: Request, _env: unknown, user: AuthUser) => {
			captured = user;
			return new Response("ok");
		};
		const env = envWithUser({ role: 2, status: 0, email_verified_at: 1700000000 });
		const token = await createJwtForRole(UserRole.User, 5);
		const res = await wrappedRequest(token, withVerifiedEmail(handler), env);
		expect(res.status).toBe(200);
		expect(captured).toEqual({ userId: 5, role: 2 });
	});

	it("returns 403 EMAIL_NOT_VERIFIED when email is unverified", async () => {
		const handler = vi.fn(
			async (_req: Request, _env: unknown, _user: AuthUser) => new Response("ok"),
		);
		const env = envWithUser({ role: 0, status: 0, email_verified_at: 0 });
		const token = await createJwtForRole(UserRole.User, 5);
		const res = await wrappedRequest(token, withVerifiedEmail(handler), env);
		expect(res.status).toBe(403);
		expect(await res.json()).toEqual(EMAIL_NOT_VERIFIED_PAYLOAD);
		expect(handler).not.toHaveBeenCalled();
	});

	it("returns 403 USER_BANNED before EMAIL_NOT_VERIFIED (banned + unverified)", async () => {
		const handler = vi.fn(
			async (_req: Request, _env: unknown, _user: AuthUser) => new Response("ok"),
		);
		const env = envWithUser({ role: 0, status: -1, email_verified_at: 0 });
		const token = await createJwtForRole(UserRole.User, 5);
		const res = await wrappedRequest(token, withVerifiedEmail(handler), env);
		expect(res.status).toBe(403);
		const data = (await res.json()) as { error: { code: string } };
		expect(data.error.code).toBe("USER_BANNED");
		expect(handler).not.toHaveBeenCalled();
	});
});

async function wrappedRequest(
	token: string,
	wrapped: (req: Request, env: unknown) => Promise<Response>,
	env: unknown,
): Promise<Response> {
	const req = new Request("https://example.com/api/test", {
		headers: { Authorization: `Bearer ${token}` },
	});
	return wrapped(req, env);
}
