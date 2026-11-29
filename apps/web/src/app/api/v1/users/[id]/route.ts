import { NextResponse } from "next/server";
import { proxyRoute } from "@/lib/forum-route-proxy";

export const GET = proxyRoute<{ id: string }>({
	method: "GET",
	path: (p) => `/api/v1/users/${Number.parseInt(p.id, 10)}`,
	auth: "optional",
	query: "none",
	validateRequest: (_req, p) => {
		const userId = Number.parseInt(p.id, 10);
		if (Number.isNaN(userId) || userId <= 0) {
			return NextResponse.json(
				{ error: { code: "INVALID_ID", message: "Invalid user ID" } },
				{ status: 400 },
			);
		}
		return null;
	},
});
