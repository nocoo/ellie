function getAdminEmails(): Set<string> {
	const raw = process.env.ADMIN_EMAILS ?? "";
	return new Set(
		raw
			.split(",")
			.map((e) => e.trim().toLowerCase())
			.filter(Boolean),
	);
}

export function isAdmin(email: string | undefined | null): boolean {
	if (!email) return false;
	return getAdminEmails().has(email.toLowerCase());
}

export interface AdminInfo {
	sub: string;
	email: string;
	name: string;
	image?: string;
}

export function resolveAdmin(
	session: {
		user?: { id?: string; email?: string | null; name?: string | null; image?: string | null };
	} | null,
): AdminInfo | null {
	if (!session?.user) return null;

	if (!isAdmin(session.user.email)) return null;

	return {
		sub: session.user.id ?? "",
		email: session.user.email ?? "",
		name: session.user.name ?? "",
		image: session.user.image ?? undefined,
	};
}
