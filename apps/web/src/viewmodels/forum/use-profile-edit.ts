"use client";

import type { User } from "@ellie/types";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useForumToast } from "@/components/forum/forum-toast";
import { ApiError, apiClient } from "@/lib/api-client";
import { getErrorMessage } from "@/lib/error-messages";

/**
 * Profile form data shape.
 *
 * NOTE — `email` is intentionally absent: per spec (msg=c0ddbe6d), the
 * email address is only editable from the dedicated email-verification
 * page, not from the general profile form. The worker enforces this with
 * `EMAIL_NOT_EDITABLE_HERE`. `avatar` continues to live in its own upload
 * widget. Admin-only fields (status/role/counters/IP/group) are not part
 * of public profile and stay out of this shape.
 */
export interface ProfileFormData {
	gender: number;
	birthYear: number;
	birthMonth: number;
	birthDay: number;
	resideProvince: string;
	resideCity: string;
	graduateSchool: string;
	campus: string;
	bio: string;
	interest: string;
	qq: string;
	site: string;
	signature: string;
}

export interface ProfileEditState {
	submitting: boolean;
	error: string | null;
	form: ProfileFormData;
}

export interface ProfileEditActions {
	setField: <K extends keyof ProfileFormData>(field: K, value: ProfileFormData[K]) => void;
	handleSave: () => Promise<void>;
	clearError: () => void;
	resetForm: () => void;
}

export interface UseProfileEditReturn {
	state: ProfileEditState;
	actions: ProfileEditActions;
}

export interface UseProfileEditOptions {
	initialData: ProfileFormData;
	open: boolean;
	onSuccess?: () => void;
}

export const GENDER_OPTIONS = [
	{ value: 0, label: "未设置" },
	{ value: 1, label: "男" },
	{ value: 2, label: "女" },
];

export function createDefaultFormData(): ProfileFormData {
	return {
		gender: 0,
		birthYear: 0,
		birthMonth: 0,
		birthDay: 0,
		resideProvince: "",
		resideCity: "",
		graduateSchool: "",
		campus: "",
		bio: "",
		interest: "",
		qq: "",
		site: "",
		signature: "",
	};
}

export function createFormDataFromUser(user: ProfileFormData): ProfileFormData {
	return {
		gender: user.gender,
		birthYear: user.birthYear,
		birthMonth: user.birthMonth,
		birthDay: user.birthDay,
		resideProvince: user.resideProvince,
		resideCity: user.resideCity,
		graduateSchool: user.graduateSchool,
		campus: user.campus,
		bio: user.bio,
		interest: user.interest,
		qq: user.qq,
		site: user.site,
		signature: user.signature,
	};
}

/**
 * Build a PATCH containing only edits made in this dialog.
 * Unchanged legacy values may not pass today's validation rules.
 * Pure function for testability.
 */
export function buildProfilePayload(
	form: ProfileFormData,
	initialData: ProfileFormData,
): Partial<ProfileFormData> {
	const payload: Partial<ProfileFormData> = createFormDataFromUser(form);
	for (const key of Object.keys(payload) as (keyof ProfileFormData)[]) {
		if (form[key] === initialData[key]) delete payload[key];
	}
	if ("birthYear" in payload || "birthMonth" in payload || "birthDay" in payload) {
		payload.birthYear = form.birthYear;
		payload.birthMonth = form.birthMonth;
		payload.birthDay = form.birthDay;
	}
	return payload;
}

export function validateBirthDate(
	year: number,
	month: number,
	day: number,
): { valid: boolean; error?: string } {
	if (year === 0 && month === 0 && day === 0) {
		return { valid: true };
	}

	if (year !== 0) {
		if (year < 1900 || year > 2100) {
			return { valid: false, error: "出生年份需在 1900-2100 之间" };
		}
	}

	if (month !== 0) {
		if (month < 1 || month > 12) {
			return { valid: false, error: "出生月份需在 1-12 之间" };
		}
	}

	if (day !== 0) {
		if (day < 1 || day > 31) {
			return { valid: false, error: "出生日期需在 1-31 之间" };
		}
	}

	return { valid: true };
}

export async function submitProfileUpdate(payload: Partial<ProfileFormData>): Promise<void> {
	await apiClient.patch<User>("/api/v1/users/me", payload);
}

export function useProfileEdit({
	initialData,
	open,
	onSuccess,
}: UseProfileEditOptions): UseProfileEditReturn {
	const router = useRouter();
	const toast = useForumToast();

	const [form, setForm] = useState<ProfileFormData>(() => createFormDataFromUser(initialData));
	const initialForm = useRef(createFormDataFromUser(initialData));
	const [submitting, setSubmitting] = useState(false);
	const submittingRef = useRef(false);
	const wasOpen = useRef(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (open && !wasOpen.current) {
			initialForm.current = createFormDataFromUser(initialData);
			setForm(initialForm.current);
			setError(null);
		}
		wasOpen.current = open;
	}, [open, initialData]);

	const setField = useCallback(
		<K extends keyof ProfileFormData>(field: K, value: ProfileFormData[K]) => {
			setForm((prev) => ({ ...prev, [field]: value }));
		},
		[],
	);

	const clearError = useCallback(() => {
		setError(null);
	}, []);

	const resetForm = useCallback(() => {
		initialForm.current = createFormDataFromUser(initialData);
		setForm(initialForm.current);
		setError(null);
	}, [initialData]);

	const handleSave = useCallback(async () => {
		if (submittingRef.current) return;

		const payload = buildProfilePayload(form, initialForm.current);
		if (Object.keys(payload).length === 0) {
			setError(null);
			onSuccess?.();
			return;
		}
		if ("birthYear" in payload) {
			const birthValidation = validateBirthDate(form.birthYear, form.birthMonth, form.birthDay);
			if (!birthValidation.valid) {
				setError(birthValidation.error ?? "生日格式有误");
				return;
			}
		}

		submittingRef.current = true;
		setSubmitting(true);
		setError(null);

		try {
			await submitProfileUpdate(payload);
			initialForm.current = createFormDataFromUser(form);

			if (onSuccess) {
				onSuccess();
			}
			toast.success("个人资料已保存");
			router.refresh();
		} catch (err) {
			const code = err instanceof ApiError ? err.code : undefined;
			const message = getErrorMessage(code, "save");
			setError(message);
			toast.error({ title: "保存失败", description: message });
		} finally {
			submittingRef.current = false;
			setSubmitting(false);
		}
	}, [form, onSuccess, router, toast]);

	return {
		state: {
			submitting,
			error,
			form,
		},
		actions: {
			setField,
			handleSave,
			clearError,
			resetForm,
		},
	};
}
