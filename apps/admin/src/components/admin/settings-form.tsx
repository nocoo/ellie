"use client";

import { Badge, Button, Input, Label, LayerCard, Switch } from "@nocoo/basalt";
import { PageHeader } from "@nocoo/basalt/components/page-header";
import { Textarea } from "@nocoo/basalt/components/textarea";
import type { LucideIcon } from "@nocoo/basalt/icons";
import {
	Globe,
	ListOrdered,
	MessagesSquare,
	RotateCcw,
	Save,
	Search,
	Settings2,
	ShieldCheck,
	SlidersHorizontal,
	Users,
} from "@nocoo/basalt/icons";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { twMerge as cn } from "tailwind-merge";
import { AdminInlineMessage } from "@/components/admin/admin-inline-message";
import { AdminSaveBar } from "@/components/admin/admin-save-bar";
import {
	FEATURE_GROUPS,
	type FeatureFieldDef,
	toFormValues as toFeatureFormValues,
} from "@/viewmodels/admin/features";
import {
	getChangedSettings,
	SETTING_GROUPS,
	type SettingFieldDef,
	type SettingsDetailMap,
	toFormValues as toGeneralFormValues,
	updateSettings,
} from "@/viewmodels/admin/settings";

type UnifiedField = (SettingFieldDef | FeatureFieldDef) & {
	min?: number;
	suffix?: string;
};

interface UnifiedGroup {
	id: string;
	title: string;
	description: string;
	icon: LucideIcon;
	fields: UnifiedField[];
}

interface SettingsFormShellProps {
	title: string;
	titleIcon: LucideIcon;
	description: string;
	groups: UnifiedGroup[];
	initialValues: Record<string, string>;
	gridClassName: string;
	cardFields?: boolean;
	isFieldDisabled?: (
		groupId: string,
		field: UnifiedField,
		values: Record<string, string>,
	) => boolean;
}

function SettingsFormShell({
	title,
	titleIcon: TitleIcon,
	description,
	groups,
	initialValues,
	gridClassName,
	cardFields = false,
	isFieldDisabled,
}: SettingsFormShellProps) {
	const router = useRouter();
	const [savedValues, setSavedValues] = useState(initialValues);
	const [formValues, setFormValues] = useState<Record<string, string>>(initialValues);
	const [saving, setSaving] = useState(false);
	const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

	const dirty = useMemo(
		() => Object.keys(getChangedSettings(formValues, savedValues)).length > 0,
		[formValues, savedValues],
	);

	const handleChange = useCallback((key: string, value: string) => {
		setFormValues((prev) => ({ ...prev, [key]: value }));
		setMessage(null);
	}, []);

	const handleReset = useCallback(() => {
		setFormValues(savedValues);
		setMessage(null);
	}, [savedValues]);

	const handleSave = useCallback(async () => {
		const changed = getChangedSettings(formValues, savedValues);
		if (Object.keys(changed).length === 0) return;

		setSaving(true);
		setMessage(null);
		try {
			const result = await updateSettings(changed);
			setSavedValues((prev) => ({ ...prev, ...changed }));
			setMessage({ type: "success", text: `已保存 ${result.updated} 项设置` });
			router.refresh();
		} catch (err) {
			setMessage({ type: "error", text: err instanceof Error ? err.message : "保存失败" });
		} finally {
			setSaving(false);
		}
	}, [formValues, savedValues, router]);

	return (
		<div className="space-y-4">
			<PageHeader
				title={
					<span className="flex items-center gap-2">
						<TitleIcon aria-hidden="true" className="h-5 w-5 text-basalt-primary" />
						{title}
					</span>
				}
				description={description}
				actions={
					<>
						<Button variant="outline" size="sm" onClick={handleReset} disabled={!dirty || saving}>
							<RotateCcw className="mr-1 h-3.5 w-3.5" />
							重置
						</Button>
						<Button size="sm" onClick={handleSave} disabled={!dirty || saving}>
							<Save className="mr-1 h-3.5 w-3.5" />
							{saving ? "保存中..." : "保存"}
						</Button>
					</>
				}
			/>

			{message && <AdminInlineMessage variant={message.type} text={message.text} />}

			<div className="grid items-start gap-4 xl:grid-cols-[200px_minmax(0,1fr)]">
				<nav aria-label="设置分组" className="flex flex-wrap gap-1 xl:sticky xl:top-0 xl:flex-col">
					{groups.map((group) => (
						<a
							key={group.id}
							href={`#${group.id}`}
							className="rounded-md px-3 py-2 text-sm text-basalt-muted-foreground transition-colors hover:bg-basalt-accent hover:text-basalt-foreground"
						>
							{group.title}
						</a>
					))}
				</nav>
				<div className="min-w-0 space-y-4">
					{groups.map((group) => {
						const Icon = group.icon;
						return (
							<LayerCard
								padding="none"
								key={group.id}
								id={group.id}
								className="scroll-mt-4 p-4 md:p-5"
							>
								<div className="mb-4 flex items-start justify-between gap-3 border-b border-basalt-border pb-3">
									<div>
										<h2 className="flex items-center gap-2 text-sm font-semibold">
											<Icon aria-hidden="true" className="h-4 w-4 text-basalt-primary" />
											{group.title}
										</h2>
										<p className="mt-1 text-xs text-basalt-muted-foreground">{group.description}</p>
									</div>
									<Badge tone="neutral">{group.fields.length} 项</Badge>
								</div>

								<div className={gridClassName}>
									{group.fields.map((field) => (
										<FieldInput
											key={field.key}
											field={field}
											value={formValues[field.key] ?? ""}
											onChange={handleChange}
											cardFields={cardFields}
											disabled={isFieldDisabled?.(group.id, field, formValues)}
										/>
									))}
								</div>
							</LayerCard>
						);
					})}
				</div>
			</div>
			<AdminSaveBar dirty={dirty} saving={saving} onReset={handleReset} onSave={handleSave} />
		</div>
	);
}

function FieldInput({
	field,
	value,
	onChange,
	cardFields,
	disabled,
}: {
	field: UnifiedField;
	value: string;
	onChange: (key: string, value: string) => void;
	cardFields: boolean;
	disabled?: boolean;
}) {
	if (field.inputType === "switch") {
		return (
			<LayerCard
				padding="none"
				className={cn(
					"flex flex-row-reverse items-start gap-3 p-3 transition-colors",
					!cardFields && "sm:col-span-2",
					disabled && "opacity-50",
				)}
			>
				<Switch
					id={field.key}
					checked={value === "true"}
					onCheckedChange={(checked) => onChange(field.key, checked ? "true" : "false")}
					disabled={disabled}
					className="mt-0.5"
				/>
				<div className="flex-1 space-y-1">
					<Label
						htmlFor={field.key}
						className={cn("cursor-pointer font-medium", disabled && "cursor-not-allowed")}
					>
						{field.label}
					</Label>
					{field.hint && <p className="text-xs text-basalt-muted-foreground">{field.hint}</p>}
				</div>
			</LayerCard>
		);
	}

	if (field.inputType === "textarea") {
		return (
			<div className="space-y-1.5 sm:col-span-2">
				<Label htmlFor={field.key}>{field.label}</Label>
				<Textarea
					id={field.key}
					value={value}
					placeholder={field.placeholder}
					onChange={(e) => onChange(field.key, e.target.value)}
					rows={3}
				/>
				{field.hint && <p className="text-xs text-basalt-muted-foreground">{field.hint}</p>}
			</div>
		);
	}

	if (cardFields && field.inputType === "number") {
		return (
			<LayerCard
				padding="none"
				className={cn(
					"flex flex-wrap items-center gap-3 p-3 transition-colors",
					disabled && "opacity-50",
				)}
			>
				<div className="flex-1 space-y-1">
					<Label htmlFor={field.key} className="font-medium">
						{field.label}
					</Label>
					{field.hint && <p className="text-xs text-basalt-muted-foreground">{field.hint}</p>}
				</div>
				<div className="flex items-center gap-2">
					<Input
						id={field.key}
						type="number"
						value={value}
						placeholder={field.placeholder}
						onChange={(e) => onChange(field.key, e.target.value)}
						min={field.min ?? 0}
						disabled={disabled}
						className="h-8 w-20 text-center"
					/>
					{field.suffix && (
						<span className="text-sm text-basalt-muted-foreground">{field.suffix}</span>
					)}
				</div>
			</LayerCard>
		);
	}

	const htmlType =
		field.inputType === "number" ? "number" : field.inputType === "url" ? "url" : "text";
	const body = (
		<div className={cardFields ? "space-y-2" : "space-y-1.5"}>
			<Label htmlFor={field.key} className={cardFields ? "font-medium" : undefined}>
				{field.label}
			</Label>
			<Input
				id={field.key}
				type={htmlType}
				value={value}
				placeholder={field.placeholder}
				onChange={(e) => onChange(field.key, e.target.value)}
				min={field.inputType === "number" ? (field.min ?? 1) : undefined}
				disabled={disabled}
			/>
			{field.hint && <p className="text-xs text-basalt-muted-foreground">{field.hint}</p>}
		</div>
	);

	return cardFields ? (
		<LayerCard padding="none" className={cn("p-4", disabled && "opacity-50")}>
			{body}
		</LayerCard>
	) : (
		body
	);
}

const GENERAL_ICONS: Record<string, LucideIcon> = {
	"general.site": Globe,
	"general.og": MessagesSquare,
	"general.pagination": ListOrdered,
	"general.search": Search,
};

const FEATURE_ICONS: Record<string, LucideIcon> = {
	access: ShieldCheck,
	registration: Users,
	content: MessagesSquare,
	posting: ListOrdered,
};

const GENERAL_GROUPS: UnifiedGroup[] = SETTING_GROUPS.map((g) => ({
	id: g.prefix,
	title: g.title,
	description: g.description,
	icon: GENERAL_ICONS[g.prefix],
	fields: g.fields,
}));

const FEATURE_UNIFIED_GROUPS: UnifiedGroup[] = FEATURE_GROUPS.map((g) => ({
	id: g.id,
	title: g.title,
	description: g.description,
	icon: FEATURE_ICONS[g.id],
	fields: g.fields,
}));

export function SettingsForm({ initialSettings }: { initialSettings: SettingsDetailMap }) {
	return (
		<SettingsFormShell
			title="通用设置"
			titleIcon={Settings2}
			description="配置站点全局参数，更改将在保存后立即生效"
			groups={GENERAL_GROUPS}
			initialValues={toGeneralFormValues(initialSettings)}
			gridClassName="grid gap-x-5 gap-y-4 sm:grid-cols-2"
		/>
	);
}

export function FeatureSettingsForm({ initialSettings }: { initialSettings: SettingsDetailMap }) {
	return (
		<SettingsFormShell
			title="功能设置"
			titleIcon={SlidersHorizontal}
			description="控制站点功能开关和访问限制，更改将在保存后立即生效"
			groups={FEATURE_UNIFIED_GROUPS}
			initialValues={toFeatureFormValues(initialSettings)}
			gridClassName="grid gap-3 lg:grid-cols-2"
			cardFields
			isFieldDisabled={(groupId, field, values) =>
				groupId === "posting" &&
				field.key !== "features.posting.enabled" &&
				values["features.posting.enabled"] !== "true"
			}
		/>
	);
}
