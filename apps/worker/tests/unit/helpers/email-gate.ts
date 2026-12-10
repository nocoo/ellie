import { EMAIL_NOT_VERIFIED_PAYLOAD } from "@ellie/types";
import { expect } from "vitest";
import { createJwtForRole, createMockDb, makeEnv } from "../../helpers";

export function makeUnverifiedEnv(userId = 1) {
	const { db, calls } = createMockDb({
		firstResults: {
			"SELECT role, status": { role: 0, status: 0, email_verified_at: 0 },
		},
	});
	return { env: makeEnv({ DB: db }), calls, userId };
}

export async function expectEmailNotVerifiedResponse(response: Response): Promise<void> {
	expect(response.status).toBe(403);
	const data = await response.json();
	expect(data).toEqual(EMAIL_NOT_VERIFIED_PAYLOAD);
}

export async function unverifiedUserJwt(userId = 1): Promise<string> {
	return createJwtForRole(0, userId);
}
