/**
 * Server-only Next.js route-handler proxy for the Worker forum API.
 *
 * Enforces Origin/Referer CSRF gate, NextAuth -> Worker JWT acquisition,
 * `forumApi.<verb>` forwarding, `ForumApiError` translation, and unknown-error 500.
 */

import "server-only";

import { type NextRequest, NextResponse } from "next/server";
import { extractClientIp } from "@/lib/client-ip";
import { isMutatingMethod, validateOrigin } from "@/lib/csrf";
import { type ClientContext, ForumApiError, forumApi } from "@/lib/forum-api";
import { authPatch, getWorkerJwt } from "@/lib/forum-auth";
import { forumApiErrorToProxyResponse } from "@/lib/proxy-error";

export type ProxyVerb = "GET" | "POST" | "PATCH" | "DELETE";
export type ProxyAuthMode = "required" | "optional" | "none" | "patch" | "custom";
export type ProxyCsrfMode = "auto" | "always" | "never";
export type ProxyBodyMode = "json" | "empty" | "none" | ((req: Request) => Promise<unknown>);
export type ProxyQueryMode = "passthrough" | "none" | readonly string[];

export interface ProxyDispatchInput {
	method: ProxyVerb;
	path: string;
	jwt: string | null;
	body: unknown;
	query: Record<string, string> | undefined;
	client: ClientContext;
}

export interface ProxyRouteOptions<P> {
	method: ProxyVerb;
	path: (params: P) => string;
	auth?: ProxyAuthMode;
	csrf?: ProxyCsrfMode;
	body?: ProxyBodyMode;
	query?: ProxyQueryMode;
	successStatus?: number;
	noContent?: boolean;
	getAllOnPublic?: boolean;
	omitClientOnGet?: boolean;
	validateRequest?: (request: NextRequest | Request, params: P) => Response | null;
	read?: (
		ctx: ProxyDispatchInput & { params: P; request: NextRequest | Request },
	) => Promise<unknown>;
	perform?: (
		ctx: ProxyDispatchInput & { params: P; request: NextRequest | Request },
	) => Promise<unknown>;
	onSuccess?: (
		result: unknown,
		ctx: { params: P; request: NextRequest | Request; body: unknown },
	) => Promise<void> | void;
	transform?: (result: unknown, ctx: { params: P }) => unknown;
	onForumApiError?: (err: ForumApiError) => Response;
	debugTag?: string;
}

export type ProxyRouteHandler<P> = (
	request: NextRequest | Request,
	ctx?: { params: Promise<P> },
) => Promise<Response>;

function csrfRejected(): Response {
	return NextResponse.json(
		{ error: { code: "CSRF_REJECTED", message: "Origin not allowed" } },
		{ status: 403 },
	);
}

function notAuthenticated(): Response {
	return NextResponse.json(
		{ error: { code: "NOT_AUTHENTICATED", message: "Not authenticated" } },
		{ status: 401 },
	);
}

function internalError(): Response {
	return NextResponse.json(
		{ error: { code: "INTERNAL_ERROR", message: "Internal server error" } },
		{ status: 500 },
	);
}

function csrfBlocks(request: Request, mode: ProxyCsrfMode): boolean {
	if (mode === "never") return false;
	const required = mode === "always" || isMutatingMethod(request.method);
	if (!required) return false;
	return !validateOrigin(request);
}

type FlatQuery = Record<string, string>;

function pickQuery(request: NextRequest | Request, mode: ProxyQueryMode): FlatQuery | undefined {
	if (mode === "none") return undefined;
	const sp = new URL(request.url).searchParams;
	if (mode === "passthrough") {
		const out: FlatQuery = {};
		let any = false;
		sp.forEach((value, key) => {
			out[key] = value;
			any = true;
		});
		return any ? out : undefined;
	}
	const allowed: FlatQuery = {};
	let any = false;
	for (const key of mode) {
		const v = sp.get(key);
		if (v !== null) {
			allowed[key] = v;
			any = true;
		}
	}
	return any ? allowed : undefined;
}

async function readBody(request: Request, mode: ProxyBodyMode): Promise<unknown> {
	if (mode === "none") return undefined;
	if (mode === "empty") return {};
	if (mode === "json") return request.json();
	return mode(request);
}

async function dispatch(
	input: ProxyDispatchInput,
	opts: {
		getAllOnPublic?: boolean;
		omitClientOnGet?: boolean;
		queryMode: ProxyQueryMode;
		auth: ProxyAuthMode;
	},
): Promise<unknown> {
	const { method, path, jwt, body, query, client } = input;
	if (method === "GET") {
		if (jwt) {
			return opts.omitClientOnGet
				? forumApi.getAuth<unknown>(path, jwt, query)
				: forumApi.getAuth<unknown>(path, jwt, query, client);
		}
		if (opts.getAllOnPublic) return forumApi.getAll<unknown>(path);
		if (opts.queryMode === "none") return forumApi.get<unknown>(path);
		return forumApi.get<unknown>(path, query);
	}
	if (opts.auth === "patch" && method === "PATCH") {
		const res = await authPatch<unknown>(path, body, client);
		if ("error" in res) {
			return NextResponse.json(
				{ error: { code: res.error, message: "Not authenticated" } },
				{ status: 401 },
			);
		}
		return { data: res.data, meta: res.meta };
	}
	if (!jwt) throw new Error("dispatch: missing jwt for non-GET verb");
	if (method === "POST") return forumApi.postAuth<unknown>(path, body, jwt, client);
	if (method === "PATCH") return forumApi.patchAuth<unknown>(path, body, jwt, client);
	return forumApi.deleteAuth<unknown>(path, body, jwt, client);
}

function validateOptions<P>(opts: ProxyRouteOptions<P>): void {
	if (opts.method === "GET") {
		if (opts.body !== undefined) {
			throw new Error("proxyRoute: GET handlers must not declare a body strategy");
		}
	} else {
		if (opts.read) throw new Error("proxyRoute: read is only valid for GET handlers");
		if (opts.body === undefined) {
			throw new Error(
				`proxyRoute: ${opts.method} handlers must declare body: "json" | "empty" | "none" | fn`,
			);
		}
		if (opts.query !== undefined) {
			throw new Error("proxyRoute: query is only valid for GET handlers");
		}
	}
	if ((opts.auth === "none" || opts.auth === "optional") && opts.method !== "GET") {
		throw new Error(`proxyRoute: auth: "${opts.auth}" is only supported for GET`);
	}
	if (opts.auth === "patch" && opts.method !== "PATCH") {
		throw new Error('proxyRoute: auth: "patch" is only supported for PATCH');
	}
	if (opts.auth === "custom" && !opts.perform && !opts.read) {
		throw new Error('proxyRoute: auth: "custom" requires a perform or read handler');
	}
}

function buildClientContext(request: Request): ClientContext {
	return {
		ip: extractClientIp(request) || undefined,
		userAgent: request.headers.get("User-Agent") || undefined,
	};
}

async function resolveJwt(
	auth: ProxyAuthMode,
	tag: string,
): Promise<{ jwt: string | null; error?: Response }> {
	if (auth === "required") {
		try {
			const jwt = await getWorkerJwt();
			return jwt ? { jwt } : { jwt: null, error: notAuthenticated() };
		} catch (err) {
			console.error(`[proxyRoute:${tag}] getWorkerJwt error:`, err);
			return { jwt: null, error: internalError() };
		}
	}
	if (auth === "optional") {
		try {
			return { jwt: await getWorkerJwt() };
		} catch (err) {
			console.warn(`[proxyRoute:${tag}] getWorkerJwt optional fallback:`, err);
		}
	}
	return { jwt: null };
}

async function parseBody(
	request: Request,
	method: ProxyVerb,
	mode: ProxyBodyMode | undefined,
	tag: string,
): Promise<{ body?: unknown; error?: Response }> {
	if (method === "GET") return {};
	try {
		return { body: await readBody(request, mode as ProxyBodyMode) };
	} catch (err) {
		console.error(`[proxyRoute:${tag}] body parse error:`, err);
		return {
			error: NextResponse.json(
				{ error: { code: "BAD_REQUEST", message: "Invalid request body" } },
				{ status: 400 },
			),
		};
	}
}

async function executeProxy<P>(
	opts: ProxyRouteOptions<P>,
	executor: (
		ctx: ProxyDispatchInput & { params: P; request: NextRequest | Request },
	) => Promise<unknown>,
	input: ProxyDispatchInput & { params: P; request: NextRequest | Request },
	tag: string,
): Promise<Response> {
	const successStatus = opts.successStatus ?? 200;
	const transform = opts.transform ?? ((x: unknown) => x);
	const onForumApiError = opts.onForumApiError ?? forumApiErrorToProxyResponse;
	try {
		const result = await executor(input);
		if (result instanceof Response) return result;
		if (opts.onSuccess) {
			await opts.onSuccess(result, {
				params: input.params,
				request: input.request,
				body: input.body,
			});
		}
		if (opts.noContent) {
			return new NextResponse(null, { status: 204 });
		}
		return NextResponse.json(transform(result, { params: input.params }), {
			status: successStatus,
		});
	} catch (err) {
		if (err instanceof ForumApiError) return onForumApiError(err);
		console.error(`[proxyRoute:${tag}] forumApi error:`, err);
		return internalError();
	}
}

export function proxyRoute<P = Record<string, never>>(
	opts: ProxyRouteOptions<P>,
): ProxyRouteHandler<P> {
	validateOptions(opts);

	const auth = opts.auth ?? "required";
	const csrf = opts.csrf ?? "auto";
	const query = opts.query ?? (opts.method === "GET" ? "passthrough" : "none");
	const executor =
		opts.perform ??
		opts.read ??
		((input: ProxyDispatchInput) =>
			dispatch(input, {
				getAllOnPublic: opts.getAllOnPublic,
				omitClientOnGet: opts.omitClientOnGet,
				queryMode: query,
				auth,
			}));

	return async function handler(request, ctx) {
		if (csrfBlocks(request, csrf)) return csrfRejected();

		const params = (ctx ? await ctx.params : {}) as P;
		const invalid = opts.validateRequest?.(request, params);
		if (invalid) return invalid;

		const path = opts.path(params);
		const tag = opts.debugTag ?? path;
		const jwtState = await resolveJwt(auth, opts.debugTag ?? opts.method);
		if (jwtState.error) return jwtState.error;

		const bodyState = await parseBody(request, opts.method, opts.body, tag);
		if (bodyState.error) return bodyState.error;

		return executeProxy(
			opts,
			executor,
			{
				method: opts.method,
				path,
				jwt: jwtState.jwt,
				body: bodyState.body,
				query: opts.method === "GET" ? pickQuery(request, query) : undefined,
				client: buildClientContext(request),
				params,
				request,
			},
			tag,
		);
	};
}
