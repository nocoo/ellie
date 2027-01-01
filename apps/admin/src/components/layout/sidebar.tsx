"use client";

import { ADMIN_LOGO } from "@ellie/shared";
import { VERSION_DISPLAY } from "@ellie/types";
import {
	Avatar,
	AvatarFallback,
	AvatarImage,
	Sidebar as BasaltSidebar,
	SidebarBrand,
	SidebarFooter,
	SidebarGroup,
	SidebarHeader,
	SidebarItem,
	SidebarNav,
	SidebarToggle,
	SidebarUser,
} from "@nocoo/basalt";
import {
	BarChart3,
	Calculator,
	Clock,
	Database,
	FileText,
	Filter,
	Flag,
	LayoutDashboard,
	Link as LinkIcon,
	MessagesSquare,
	Navigation,
	Paperclip,
	Scale,
	Settings,
	ShieldBan,
	ToggleLeft,
	Users,
} from "@nocoo/basalt/icons";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import type { ElementType } from "react";
import { isNavItemActive, NAV_GROUPS } from "@/lib/navigation";

const ICON_MAP: Record<string, ElementType> = {
	BarChart3,
	Calculator,
	Clock,
	Database,
	FileText,
	Filter,
	Flag,
	LayoutDashboard,
	Link: LinkIcon,
	MessagesSquare,
	Navigation,
	Paperclip,
	Scale,
	Settings,
	ShieldBan,
	ToggleLeft,
	Users,
};

export function Sidebar({
	mobile = false,
	onDismiss,
}: {
	mobile?: boolean;
	onDismiss?: () => void;
}) {
	const pathname = usePathname();
	const { data: session } = useSession();
	const userName = session?.user?.name ?? "用户";
	const handleSignOut = () => signOut({ callbackUrl: "/login" });
	const avatar = (
		<Avatar>
			{session?.user?.image && <AvatarImage src={session.user.image} alt={userName} />}
			<AvatarFallback>{userName[0] ?? "?"}</AvatarFallback>
		</Avatar>
	);
	return (
		<BasaltSidebar resizable={!mobile}>
			<SidebarHeader>
				<SidebarBrand
					logo={
						<img
							src={ADMIN_LOGO.src}
							srcSet={ADMIN_LOGO.srcSet}
							sizes="24px"
							alt="Ellie"
							width={24}
							height={24}
						/>
					}
					name="Ellie"
					version={<span className="font-mono">{VERSION_DISPLAY}</span>}
					action={
						mobile ? (
							<SidebarToggle mode="dismiss" onDismiss={onDismiss} dismissLabel="关闭导航" />
						) : (
							<SidebarToggle expandLabel="展开侧栏" collapseLabel="收起侧栏" />
						)
					}
				/>
			</SidebarHeader>
			<SidebarNav aria-label="管理后台">
				{NAV_GROUPS.map((group) => (
					<SidebarGroup
						key={group.label}
						label={group.label}
						defaultOpen={group.defaultOpen ?? true}
					>
						{group.items.map((item) => {
							const Icon = ICON_MAP[item.icon] ?? Settings;
							return (
								<SidebarItem
									key={item.href}
									active={isNavItemActive(pathname, item.href)}
									href={item.href}
									icon={<Icon aria-hidden="true" />}
									label={item.label}
								/>
							);
						})}
					</SidebarGroup>
				))}
			</SidebarNav>
			<SidebarFooter>
				<SidebarUser
					name={userName}
					email={session?.user?.email ?? ""}
					avatar={avatar}
					signOutLabel="退出登录"
					onSignOut={handleSignOut}
				/>
			</SidebarFooter>
		</BasaltSidebar>
	);
}
