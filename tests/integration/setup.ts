const WORKER_PORT = Number(process.env.L2_PORT ?? "17031");
const WORKER_URL = `http://localhost:${WORKER_PORT}`;
const READINESS_TIMEOUT_MS = 5_000;

export function getApiKeyA(): string {
	return process.env.API_KEY || "test-api-key";
}

export function getApiKeyB(): string {
	return process.env.ADMIN_API_KEY || "test-admin-api-key";
}

export function getJwtSecret(): string {
	return process.env.JWT_SECRET || "test-secret-key-for-jwt-hs256";
}

export const API_KEY_A = "DEPRECATED_USE_getApiKeyA";
export const API_KEY_B = "DEPRECATED_USE_getApiKeyB";
export const JWT_SECRET = "DEPRECATED_USE_getJwtSecret";

let workerReadyPromise: Promise<void> | null = null;

export function getWorkerUrl(): string {
	return WORKER_URL;
}

export async function createTestJwt(
	userId: number,
	role: number,
	expiresInSec = 3600,
): Promise<string> {
	const now = Math.floor(Date.now() / 1000);
	const header = { alg: "HS256", typ: "JWT" };
	const payload = {
		userId,
		role,
		exp: now + expiresInSec,
		iat: now,
	};

	const encodedHeader = base64UrlEncode(JSON.stringify(header));
	const encodedPayload = base64UrlEncode(JSON.stringify(payload));

	const data = `${encodedHeader}.${encodedPayload}`;
	const signature = await sign(data, getJwtSecret());
	const encodedSignature = base64UrlEncode(signature);

	return `${data}.${encodedSignature}`;
}

async function sign(data: string, secret: string): Promise<Uint8Array> {
	const encoder = new TextEncoder();

	const key = await crypto.subtle.importKey(
		"raw",
		encoder.encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);

	const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
	return new Uint8Array(signature);
}

function base64UrlEncode(input: string | Uint8Array): string {
	let bytes: Uint8Array;
	if (typeof input === "string") {
		bytes = new TextEncoder().encode(input);
	} else {
		bytes = input;
	}

	const base64 = btoa(String.fromCharCode(...bytes));
	return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

export async function workerFetch(path: string, init?: RequestInit): Promise<Response> {
	return fetch(`${WORKER_URL}${path}`, {
		...init,
		headers: {
			"X-API-Key": getApiKeyA(),
			...init?.headers,
		},
	});
}

export async function workerAuthFetch(
	path: string,
	jwt: string,
	init?: RequestInit,
): Promise<Response> {
	return fetch(`${WORKER_URL}${path}`, {
		...init,
		headers: {
			"X-API-Key": getApiKeyA(),
			Authorization: `Bearer ${jwt}`,
			...init?.headers,
		},
	});
}

export async function workerPost(
	path: string,
	body: Record<string, unknown>,
	jwt?: string,
): Promise<Response> {
	const headers: Record<string, string> = {
		"X-API-Key": getApiKeyA(),
		"Content-Type": "application/json",
	};
	if (jwt) headers.Authorization = `Bearer ${jwt}`;

	return fetch(`${WORKER_URL}${path}`, {
		method: "POST",
		headers,
		body: JSON.stringify(body),
	});
}

function fnv1a(str: string): number {
	let hash = 2166136261;
	for (let i = 0; i < str.length; i++) {
		hash ^= str.charCodeAt(i);
		hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
	}
	return hash >>> 0;
}

function fnv1aResume(state: number, str: string): number {
	let h = state;
	for (let i = 0; i < str.length; i++) {
		h ^= str.charCodeAt(i);
		h += (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24);
	}
	return h >>> 0;
}

function prngFromHash(initialHash: number, length: number): string {
	let state = initialHash;
	let result = "";
	while (result.length < length) {
		state ^= state << 13;
		state ^= state >>> 17;
		state ^= state << 5;
		state >>>= 0;
		result += state.toString(16).padStart(8, "0");
	}
	return result.substring(0, length);
}

async function sha256Hex(input: string): Promise<string> {
	const bytes = new TextEncoder().encode(input);
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function solveFormat1(
	token: string,
	c: number,
	s: number,
	d: number,
): Promise<number[]> {
	const solutions: number[] = [];
	const tokenFnv = fnv1a(token);
	for (let i = 0; i < c; i++) {
		const saltSeed = fnv1aResume(tokenFnv, String(i + 1));
		const targetSeed = fnv1aResume(saltSeed, "d");
		const salt = prngFromHash(saltSeed, s);
		const target = prngFromHash(targetSeed, d);
		let nonce = 0;
		for (;;) {
			const hash = await sha256Hex(salt + String(nonce));
			if (hash.startsWith(target)) {
				solutions.push(nonce);
				break;
			}
			nonce++;
		}
	}
	return solutions;
}

export async function issueCapToken(): Promise<string> {
	const issued = await workerPost("/api/v1/cap/challenge", {});
	if (!issued.ok) throw new Error(`cap challenge failed: ${issued.status}`);
	const { token, challenge } = (await issued.json()) as {
		token: string;
		challenge: { c: number; s: number; d: number };
	};
	const solutions = await solveFormat1(token, challenge.c, challenge.s, challenge.d);
	const redeemed = await workerPost("/api/v1/cap/redeem", { token, solutions });
	if (!redeemed.ok) throw new Error(`cap redeem failed: ${redeemed.status}`);
	const body = (await redeemed.json()) as { token?: string };
	if (!body.token) throw new Error("cap redeem missing token");
	return body.token;
}

export async function workerPatch(
	path: string,
	body: Record<string, unknown>,
	jwt?: string,
): Promise<Response> {
	const headers: Record<string, string> = {
		"X-API-Key": getApiKeyA(),
		"Content-Type": "application/json",
	};
	if (jwt) headers.Authorization = `Bearer ${jwt}`;

	return fetch(`${WORKER_URL}${path}`, {
		method: "PATCH",
		headers,
		body: JSON.stringify(body),
	});
}

export async function workerDelete(path: string, jwt?: string): Promise<Response> {
	const headers: Record<string, string> = {
		"X-API-Key": getApiKeyA(),
	};
	if (jwt) headers.Authorization = `Bearer ${jwt}`;

	return fetch(`${WORKER_URL}${path}`, {
		method: "DELETE",
		headers,
	});
}

export async function adminFetch(path: string, init?: RequestInit): Promise<Response> {
	return fetch(`${WORKER_URL}${path}`, {
		...init,
		headers: {
			"X-API-Key": getApiKeyB(),
			...init?.headers,
		},
	});
}

export async function adminGet(path: string): Promise<Response> {
	return adminFetch(path);
}

export async function adminPost(path: string, body: Record<string, unknown>): Promise<Response> {
	return fetch(`${WORKER_URL}${path}`, {
		method: "POST",
		headers: {
			"X-API-Key": getApiKeyB(),
			"Content-Type": "application/json",
		},
		body: JSON.stringify(body),
	});
}

export async function adminPatch(path: string, body: Record<string, unknown>): Promise<Response> {
	return fetch(`${WORKER_URL}${path}`, {
		method: "PATCH",
		headers: {
			"X-API-Key": getApiKeyB(),
			"Content-Type": "application/json",
		},
		body: JSON.stringify(body),
	});
}

export async function adminPut(path: string, body: Record<string, unknown>): Promise<Response> {
	return fetch(`${WORKER_URL}${path}`, {
		method: "PUT",
		headers: {
			"X-API-Key": getApiKeyB(),
			"Content-Type": "application/json",
		},
		body: JSON.stringify(body),
	});
}

export async function adminDelete(path: string): Promise<Response> {
	return fetch(`${WORKER_URL}${path}`, {
		method: "DELETE",
		headers: {
			"X-API-Key": getApiKeyB(),
		},
	});
}

export async function startWorker(): Promise<void> {
	if (workerReadyPromise) return workerReadyPromise;

	workerReadyPromise = (async () => {
		const start = Date.now();
		while (Date.now() - start < READINESS_TIMEOUT_MS) {
			try {
				const response = await fetch(`${WORKER_URL}/api/live`);
				if (response.ok) {
					console.log(`[L2] Worker reachable on port ${WORKER_PORT}`);
					return;
				}
			} catch {}
			await new Promise((r) => setTimeout(r, 200));
		}
		throw new Error(
			`[L2] Worker not reachable on port ${WORKER_PORT}. Run integration tests via \`bun run test:e2e:api\` (scripts/run-l2.ts).`,
		);
	})();

	return workerReadyPromise;
}

export async function stopWorker(): Promise<void> {
	workerReadyPromise = null;
}

export function getBaseUrl(): string {
	return WORKER_URL;
}

export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
	return workerFetch(path, init);
}

export async function apiPost(
	path: string,
	body: Record<string, unknown>,
	headers?: Record<string, string>,
): Promise<Response> {
	return fetch(`${WORKER_URL}${path}`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			"X-API-Key": getApiKeyA(),
			...headers,
		},
		body: JSON.stringify(body),
	});
}

export async function apiPatch(
	path: string,
	body: Record<string, unknown>,
	headers?: Record<string, string>,
): Promise<Response> {
	return fetch(`${WORKER_URL}${path}`, {
		method: "PATCH",
		headers: {
			"Content-Type": "application/json",
			"X-API-Key": getApiKeyA(),
			...headers,
		},
		body: JSON.stringify(body),
	});
}

export async function apiDelete(path: string, headers?: Record<string, string>): Promise<Response> {
	return fetch(`${WORKER_URL}${path}`, {
		method: "DELETE",
		headers: {
			"X-API-Key": getApiKeyA(),
			...headers,
		},
	});
}

export function getDefaultAuthHeaders(): Record<string, string> {
	return { "X-API-Key": getApiKeyA() };
}

export const DEFAULT_AUTH_HEADERS: Record<string, string> = {
	"X-API-Key": "DEPRECATED_USE_getDefaultAuthHeaders",
};

export const startServer = startWorker;

export const stopServer = stopWorker;
