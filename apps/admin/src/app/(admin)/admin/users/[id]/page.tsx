"use client";

import { useParams } from "next/navigation";
import { UserDetailPanel } from "@/components/admin/user-detail-panel";

export default function UserDetailPage() {
	const params = useParams();
	const userId = Number(params.id);
	return <UserDetailPanel userId={userId} />;
}
