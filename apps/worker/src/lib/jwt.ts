export interface JwtPayload {
	userId: number;
	role: number;
	exp: number;
	iat?: number;
}

export async function createJwt(payload: Omit<JwtPayload, "iat">, secret: string): Promise<string> {
	const now = Math.floor(Date.now() / 1000);
	const fullPayload: JwtPayload = {
		...payload,
		iat: now,
	};

	const header = { alg: "HS256", typ: "JWT" };
	const encodedHeader = base64UrlEncode(JSON.stringify(header));

	const encodedPayload = base64UrlEncode(JSON.stringify(fullPayload));

	const data = `${encodedHeader}.${encodedPayload}`;
	const signature = await sign(data, secret);
	const encodedSignature = base64UrlEncode(signature);

	return `${data}.${encodedSignature}`;
}

export async function verifyJwt(token: string, secret: string): Promise<JwtPayload> {
	const parts = token.split(".");
	if (parts.length !== 3) {
		throw new Error("Invalid token format");
	}

	const [encodedHeader, encodedPayload, encodedSignature] = parts;

	const data = `${encodedHeader}.${encodedPayload}`;
	const expectedSignature = await sign(data, secret);
	const encodedExpectedSignature = base64UrlEncode(expectedSignature);

	if (encodedSignature !== encodedExpectedSignature) {
		throw new Error("Invalid signature");
	}

	const payload = JSON.parse(
		new TextDecoder().decode(base64UrlDecode(encodedPayload ?? "")),
	) as JwtPayload;

	return payload;
}

/**
 * Checks if a JWT token is expired.
 *
 * @param payload - JWT payload
 * @returns boolean - true if expired, false otherwise
 */
export function isTokenExpired(payload: JwtPayload): boolean {
	return payload.exp < Math.floor(Date.now() / 1000);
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

function base64UrlDecode(input: string): Uint8Array {
	const padded = input + "=".repeat((4 - (input.length % 4)) % 4);

	const base64 = padded.replace(/-/g, "+").replace(/_/g, "/");

	const binaryString = atob(base64);
	const bytes = new Uint8Array(binaryString.length);
	for (let i = 0; i < binaryString.length; i++) {
		bytes[i] = binaryString.charCodeAt(i);
	}

	return bytes;
}
