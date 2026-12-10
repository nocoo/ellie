import type { AuthUser } from "../middleware/auth";
import { authMiddlewareVerified, requireVerifiedEmail } from "../middleware/auth";
import type { Env } from "./env";

export type AuthenticatedHandler = (
	request: Request,
	env: Env,
	user: AuthUser,
	ctx?: ExecutionContext,
) => Promise<Response>;

export function withAuthVerified(handler: AuthenticatedHandler) {
	return async (request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> => {
		const authResult = await authMiddlewareVerified(request, env);
		if (authResult instanceof Response) return authResult;
		return ctx
			? handler(request, env, authResult.user, ctx)
			: handler(request, env, authResult.user);
	};
}

export function withVerifiedEmail(handler: AuthenticatedHandler) {
	return async (request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> => {
		const authResult = await requireVerifiedEmail(request, env);
		if (authResult instanceof Response) return authResult;
		return ctx
			? handler(request, env, authResult.user, ctx)
			: handler(request, env, authResult.user);
	};
}
