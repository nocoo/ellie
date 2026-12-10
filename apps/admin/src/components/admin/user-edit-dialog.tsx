"use client";

import {
	Button,
	Dialog,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	Input,
	Label,
	LayerCard,
} from "@nocoo/basalt";
import { SectionRule } from "@nocoo/basalt/components/section-rule";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@nocoo/basalt/components/select";
import { Textarea } from "@nocoo/basalt/components/textarea";
import type { LucideIcon } from "@nocoo/basalt/icons";
import {
	BookUser,
	ChartNoAxesCombined,
	Clock3,
	Globe,
	Palette,
	Save,
	ShieldCheck,
	User as UserIcon,
	X,
} from "@nocoo/basalt/icons";
import { useCallback, useEffect, useMemo, useReducer } from "react";
import { twMerge as cn } from "tailwind-merge";
import { AdminDialogContent } from "@/components/admin/admin-dialog-content";
import type { User, UserUpdate } from "@/viewmodels/admin/users";
import { AdminInlineMessage } from "./admin-inline-message";

export interface UserEditDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	user: User | null;
	loading?: boolean;
	error?: string | null;
	onSave: (id: number, data: UserUpdate) => void;
}

const STATUS_OPTIONS = [
	{ value: 0, label: "正常" },
	{ value: -1, label: "已封禁" },
	{ value: -2, label: "已归档" },
];

const ROLE_OPTIONS = [
	{ value: 0, label: "普通会员" },
	{ value: 1, label: "管理员" },
	{ value: 2, label: "超级版主" },
	{ value: 3, label: "版主" },
];

// Single-column + break-all prevents 39-char IPv6 addresses from overflowing the dialog.
export const IP_INPUT_CLASSNAME = "font-mono w-full min-w-0 break-all";

type StringKey =
	| "username"
	| "email"
	| "emailNormalized"
	| "groupTitle"
	| "groupColor"
	| "customTitle"
	| "signature"
	| "resideProvince"
	| "resideCity"
	| "graduateSchool"
	| "bio"
	| "interest"
	| "qq"
	| "site"
	| "campus"
	| "regIp"
	| "lastIp";

type NumberKey =
	| "emailVerifiedAt"
	| "emailChangedAt"
	| "status"
	| "role"
	| "credits"
	| "coins"
	| "threads"
	| "posts"
	| "digestPosts"
	| "lastActivity"
	| "regDate"
	| "lastLogin"
	| "groupStars"
	| "gender"
	| "birthYear"
	| "birthMonth"
	| "birthDay";

type FormState = Record<StringKey, string> & Record<NumberKey, number>;

const STRING_KEYS: readonly StringKey[] = [
	"username",
	"email",
	"emailNormalized",
	"groupTitle",
	"groupColor",
	"customTitle",
	"signature",
	"resideProvince",
	"resideCity",
	"graduateSchool",
	"bio",
	"interest",
	"qq",
	"site",
	"campus",
	"regIp",
	"lastIp",
];

const NUMBER_KEYS: readonly NumberKey[] = [
	"emailVerifiedAt",
	"emailChangedAt",
	"status",
	"role",
	"credits",
	"coins",
	"threads",
	"posts",
	"digestPosts",
	"lastActivity",
	"regDate",
	"lastLogin",
	"groupStars",
	"gender",
	"birthYear",
	"birthMonth",
	"birthDay",
];

function blankForm(): FormState {
	const state = {} as Record<string, string | number>;
	for (const k of STRING_KEYS) state[k] = "";
	for (const k of NUMBER_KEYS) state[k] = 0;
	return state as FormState;
}

function fromUser(u: User): FormState {
	const state = blankForm();
	const rec = u as unknown as Record<string, unknown>;
	for (const k of STRING_KEYS) state[k] = typeof rec[k] === "string" ? rec[k] : "";
	for (const k of NUMBER_KEYS) state[k] = typeof rec[k] === "number" ? rec[k] : 0;
	return state;
}

type FormAction =
	| { type: "set"; field: keyof FormState; value: string | number }
	| { type: "reset"; user: User };

function reducer(state: FormState, action: FormAction): FormState {
	return action.type === "set" ? { ...state, [action.field]: action.value } : fromUser(action.user);
}

type FieldItem =
	| { kind: "string"; field: StringKey; label: string; placeholder?: string; className?: string }
	| { kind: "number"; field: NumberKey; label: string; hint?: string }
	| { kind: "textarea"; field: StringKey; label: string; rows?: number }
	| {
			kind: "pair";
			fields: readonly { field: NumberKey; label: string }[];
	  };

interface FormSectionDef {
	id: string;
	navLabel: string;
	title: string;
	icon: LucideIcon;
	cols?: 1 | 2 | 3;
	muted?: boolean;
	testId?: string;
	fields: readonly FieldItem[];
	textareas?: readonly { field: StringKey; label: string; rows?: number }[];
}

const NAV_SECTIONS: readonly { id: string; label: string; icon: LucideIcon }[] = [
	{ id: "identity", label: "基本信息", icon: UserIcon },
	{ id: "permissions", label: "权限", icon: ShieldCheck },
	{ id: "counters", label: "积分计数", icon: ChartNoAxesCombined },
	{ id: "decoration", label: "用户组", icon: Palette },
	{ id: "profile", label: "个人资料", icon: BookUser },
	{ id: "timestamps", label: "时间", icon: Clock3 },
	{ id: "network", label: "IP 信息", icon: Globe },
];

const IDENTITY_SECTION: FormSectionDef = {
	id: "identity",
	navLabel: "基本信息",
	title: "基本信息",
	icon: UserIcon,
	cols: 2,
	fields: [
		{ kind: "string", field: "username", label: "用户名", placeholder: "输入用户名" },
		// type="text" (not "email") so admins can edit malformed legacy addresses.
		{ kind: "string", field: "email", label: "邮箱地址", placeholder: "user@example.com" },
		{
			kind: "string",
			field: "emailNormalized",
			label: "标准化邮箱",
			placeholder: "去除首尾空格并转为小写，非空时须唯一",
		},
		{ kind: "number", field: "emailVerifiedAt", label: "邮箱验证时间", hint: "Unix 秒, 0=未验证" },
		{ kind: "number", field: "emailChangedAt", label: "邮箱最近修改", hint: "Unix 秒" },
	],
};

const LOWER_SECTIONS: readonly FormSectionDef[] = [
	{
		id: "counters",
		navLabel: "积分计数",
		title: "积分与计数",
		icon: ChartNoAxesCombined,
		cols: 3,
		fields: [
			{ kind: "number", field: "credits", label: "积分" },
			{ kind: "number", field: "coins", label: "金币" },
			{ kind: "number", field: "digestPosts", label: "精华数" },
			{ kind: "number", field: "threads", label: "主题数" },
			{ kind: "number", field: "posts", label: "帖子数" },
		],
	},
	{
		id: "decoration",
		navLabel: "用户组",
		title: "用户组装饰",
		icon: Palette,
		cols: 2,
		fields: [
			{ kind: "string", field: "groupTitle", label: "用户组标题" },
			{ kind: "number", field: "groupStars", label: "用户组星级" },
			{ kind: "string", field: "groupColor", label: "用户组颜色", placeholder: "#rrggbb" },
			{ kind: "string", field: "customTitle", label: "自定义头衔" },
		],
		textareas: [{ field: "signature", label: "个性签名", rows: 2 }],
	},
	{
		id: "profile",
		navLabel: "个人资料",
		title: "个人资料",
		icon: BookUser,
		cols: 3,
		fields: [
			{ kind: "number", field: "gender", label: "性别", hint: "0=未设, 1=男, 2=女" },
			{ kind: "number", field: "birthYear", label: "出生年" },
			{
				kind: "pair",
				fields: [
					{ field: "birthMonth", label: "月" },
					{ field: "birthDay", label: "日" },
				],
			},
			{ kind: "string", field: "resideProvince", label: "居住省份" },
			{ kind: "string", field: "resideCity", label: "居住城市" },
			{ kind: "string", field: "graduateSchool", label: "毕业院校" },
			{ kind: "string", field: "campus", label: "校区" },
			{ kind: "string", field: "qq", label: "QQ" },
			{ kind: "string", field: "site", label: "个人主页" },
		],
		textareas: [
			{ field: "bio", label: "个人简介" },
			{ field: "interest", label: "兴趣爱好", rows: 2 },
		],
	},
	{
		id: "timestamps",
		navLabel: "时间",
		title: "时间戳",
		icon: Clock3,
		cols: 3,
		fields: [
			{ kind: "number", field: "regDate", label: "注册时间", hint: "Unix 秒" },
			{ kind: "number", field: "lastLogin", label: "最后登录", hint: "Unix 秒" },
			{ kind: "number", field: "lastActivity", label: "最后活动", hint: "Unix 秒" },
		],
	},
	{
		id: "network",
		navLabel: "IP 信息",
		title: "IP 信息",
		icon: Globe,
		cols: 1,
		muted: true,
		testId: "user-edit-ip-section",
		fields: [
			{
				kind: "string",
				field: "regIp",
				label: "注册 IP",
				placeholder: "IPv4 or IPv6",
				className: IP_INPUT_CLASSNAME,
			},
			{
				kind: "string",
				field: "lastIp",
				label: "最后登录 IP",
				placeholder: "IPv4 or IPv6",
				className: IP_INPUT_CLASSNAME,
			},
		],
	},
];

const GRID_COLS: Record<1 | 2 | 3, string> = {
	1: "grid gap-4 grid-cols-1",
	2: "grid gap-4 lg:grid-cols-2",
	3: "grid gap-4 lg:grid-cols-3",
};

function NumberInputField({
	id,
	label,
	value,
	onChange,
	disabled,
	hint,
}: {
	id: string;
	label: string;
	value: number;
	onChange: (v: number) => void;
	disabled?: boolean;
	hint?: string;
}) {
	return (
		<div className="grid gap-2 min-w-0">
			<Label htmlFor={id} className="flex items-center justify-between gap-2">
				<span>{label}</span>
				{hint && <span className="text-xs text-basalt-muted-foreground">{hint}</span>}
			</Label>
			<Input
				id={id}
				type="number"
				value={Number.isFinite(value) ? value : 0}
				onChange={(e) => {
					const n = Number(e.target.value);
					onChange(Number.isFinite(n) ? n : 0);
				}}
				disabled={disabled}
			/>
		</div>
	);
}

function SchemaSection({
	section,
	form,
	loading,
	setField,
}: {
	section: FormSectionDef;
	form: FormState;
	loading: boolean;
	setField: (field: keyof FormState) => (value: string | number) => void;
}) {
	return (
		<SectionRule
			id={`user-edit-${section.id}`}
			title={section.title}
			className={cn("scroll-mt-4", section.muted && "text-basalt-muted-foreground")}
		>
			<div className={GRID_COLS[section.cols ?? 2]} data-testid={section.testId}>
				{section.fields.map((item) => {
					if (item.kind === "pair") {
						return (
							<div key={item.fields[0].field} className="grid gap-4 grid-cols-2">
								{item.fields.map((sub) => (
									<NumberInputField
										key={sub.field}
										id={`edit-${sub.field}`}
										label={sub.label}
										value={form[sub.field]}
										onChange={setField(sub.field)}
										disabled={loading}
									/>
								))}
							</div>
						);
					}
					if (item.kind === "number") {
						return (
							<NumberInputField
								key={item.field}
								id={`edit-${item.field}`}
								label={item.label}
								value={form[item.field]}
								onChange={setField(item.field)}
								disabled={loading}
								hint={item.hint}
							/>
						);
					}
					if (item.kind === "string") {
						return (
							<div key={item.field} className="grid gap-2 min-w-0">
								<Label htmlFor={`edit-${item.field}`}>{item.label}</Label>
								<Input
									id={`edit-${item.field}`}
									value={form[item.field]}
									onChange={(e) => setField(item.field)(e.target.value)}
									placeholder={item.placeholder}
									disabled={loading}
									className={item.className}
								/>
							</div>
						);
					}
					return null;
				})}
			</div>
			{section.textareas?.map((ta) => (
				<div key={ta.field} className="grid gap-2 min-w-0">
					<Label htmlFor={`edit-${ta.field}`}>{ta.label}</Label>
					<Textarea
						id={`edit-${ta.field}`}
						value={form[ta.field]}
						onChange={(e) => setField(ta.field)(e.target.value)}
						disabled={loading}
						rows={ta.rows ?? 3}
					/>
				</div>
			))}
		</SectionRule>
	);
}

export function UserEditDialog({
	open,
	onOpenChange,
	user,
	loading = false,
	error,
	onSave,
}: UserEditDialogProps) {
	const [form, dispatch] = useReducer(reducer, undefined as never, blankForm);

	useEffect(() => {
		if (open && user) dispatch({ type: "reset", user });
	}, [open, user]);

	const set = useCallback(
		(field: keyof FormState) => (value: string | number) => {
			dispatch({ type: "set", field, value });
		},
		[],
	);

	const handleSave = useCallback(() => {
		if (!user || loading) return;
		// Send full form so admins can deliberately clear strings; purgedAt/purgedBy are owned by purge endpoint.
		onSave(user.id, { ...form });
	}, [user, loading, onSave, form]);

	const statusColor = useMemo(
		() =>
			form.status === 0
				? "text-basalt-primary"
				: form.status === -1
					? "text-basalt-destructive"
					: "text-basalt-muted-foreground",
		[form.status],
	);

	return (
		<Dialog open={open} onOpenChange={(next) => !loading && onOpenChange(next)}>
			<AdminDialogContent
				className={cn(
					"w-[calc(100vw-2rem)] sm:w-[640px] lg:w-[860px] sm:max-w-[860px]",
					"max-h-[85vh] overflow-hidden flex flex-col gap-0 rounded-xl p-0",
				)}
				closeControl={false}
			>
				<DialogHeader className="shrink-0 px-5 pt-5 pb-4 border-b border-basalt-border/50">
					<div className="flex items-center justify-between">
						<div className="flex items-center gap-3">
							<div className="flex h-10 w-10 items-center justify-center rounded-lg bg-basalt-primary/10">
								<UserIcon className="h-5 w-5 text-basalt-primary" />
							</div>
							<div>
								<DialogTitle className="text-lg">编辑用户</DialogTitle>
								<DialogDescription className="text-xs mt-0.5">
									{user ? `UID: ${user.id}` : "用户信息"}
								</DialogDescription>
							</div>
						</div>
						<Button
							variant="ghost"
							size="icon"
							onClick={() => onOpenChange(false)}
							disabled={loading}
							className="text-basalt-muted-foreground hover:text-basalt-foreground"
						>
							<span className="sr-only">关闭</span>
							<X aria-hidden="true" className="h-4 w-4" />
						</Button>
					</div>
				</DialogHeader>

				<nav
					aria-label="用户资料分区"
					className="flex shrink-0 flex-wrap gap-1 border-b border-basalt-border/50 px-4 py-2"
				>
					{NAV_SECTIONS.map(({ id, label, icon: Icon }) => (
						<Button
							key={id}
							type="button"
							variant="ghost"
							size="sm"
							className="h-7 gap-1.5 px-2 text-xs"
							aria-controls={`user-edit-${id}`}
							onClick={() =>
								document.getElementById(`user-edit-${id}`)?.scrollIntoView({ block: "start" })
							}
						>
							<Icon aria-hidden="true" className="h-3.5 w-3.5" />
							{label}
						</Button>
					))}
				</nav>

				{error && <AdminInlineMessage variant="error" text={error} className="mx-5 mt-4" />}

				<div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-6">
					<SchemaSection section={IDENTITY_SECTION} form={form} loading={loading} setField={set} />

					<SectionRule id="user-edit-permissions" title="权限设置" className="scroll-mt-4">
						<div className="grid gap-4 lg:grid-cols-2">
							<div className="grid gap-2 min-w-0">
								<Label htmlFor="edit-status" className="flex items-center justify-between">
									<span>账号状态</span>
									<span className={cn("text-xs", statusColor)}>
										{STATUS_OPTIONS.find((o) => o.value === form.status)?.label}
									</span>
								</Label>
								<Select
									disabled={loading}
									value={String(form.status)}
									onValueChange={(value) => set("status")(Number(value))}
								>
									<SelectTrigger id="edit-status">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{STATUS_OPTIONS.map((option) => (
											<SelectItem key={option.value} value={String(option.value)}>
												{option.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
							<div className="grid gap-2 min-w-0">
								<Label htmlFor="edit-role">用户角色</Label>
								<Select
									disabled={loading}
									value={String(form.role)}
									onValueChange={(value) => set("role")(Number(value))}
								>
									<SelectTrigger id="edit-role">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{ROLE_OPTIONS.map((option) => (
											<SelectItem key={option.value} value={String(option.value)}>
												{option.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						</div>
					</SectionRule>

					{LOWER_SECTIONS.map((section) => (
						<SchemaSection
							key={section.id}
							section={section}
							form={form}
							loading={loading}
							setField={set}
						/>
					))}

					{user && (user.purgedAt ?? 0) > 0 && (
						<SectionRule title="清除记录" className="text-basalt-muted-foreground">
							<div className="grid gap-4 lg:grid-cols-2 text-sm">
								<div className="grid gap-1 min-w-0">
									<Label className="text-basalt-muted-foreground">清除时间</Label>
									<LayerCard padding="none" className="px-3 py-2 font-mono">
										{user.purgedAt}
									</LayerCard>
								</div>
								<div className="grid gap-1 min-w-0">
									<Label className="text-basalt-muted-foreground">操作管理员 ID</Label>
									<LayerCard padding="none" className="px-3 py-2 font-mono">
										{user.purgedBy ?? 0}
									</LayerCard>
								</div>
							</div>
						</SectionRule>
					)}
				</div>

				<div className="shrink-0 px-5 py-3 border-t border-basalt-border/50">
					<div className="flex items-center justify-end gap-2">
						<Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
							取消
						</Button>
						<Button onClick={handleSave} disabled={loading} className="gap-2">
							<Save className="h-4 w-4" />
							{loading ? "保存中..." : "保存更改"}
						</Button>
					</div>
				</div>
			</AdminDialogContent>
		</Dialog>
	);
}
