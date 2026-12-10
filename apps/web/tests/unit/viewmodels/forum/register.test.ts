import { describe, expect, it } from "vitest";
import {
	buildRegisterProfile,
	canSubmitRegister,
	passwordStrength,
	REGISTER_PROFILE_DEFAULTS,
	registerErrorMessage,
	validateBirthday,
	validateEmail,
	validateQQ,
	validateSite,
	validateUsername,
} from "@/viewmodels/forum/register";

type RegisterState = Parameters<typeof canSubmitRegister>[0];

function regState(overrides: Partial<RegisterState> = {}): RegisterState {
	return {
		username: "validuser",
		password: "123456",
		confirmPassword: "123456",
		email: "user@example.com",
		...REGISTER_PROFILE_DEFAULTS,
		graduateSchool: "校内人士",
		campus: "四平路校区",
		...overrides,
	};
}

describe("field validators", () => {
	it.each(["ab", "a".repeat(15), "测试用户", "测试user_123", " ab "])(
		"validateUsername accepts %j",
		(value) => expect(validateUsername(value)).toBeNull(),
	);

	it.each(["", "   ", "a", "a".repeat(16), "user@name", "user!name", "user name"])(
		"validateUsername rejects %j",
		(value) => expect(validateUsername(value)).not.toBeNull(),
	);

	it.each<[string, ReturnType<typeof passwordStrength>]>([
		["", "none"],
		["12345", "none"],
		["123456", "weak"],
		["1234567", "weak"],
		["12345678", "medium"],
		["abcdefghij", "medium"],
		["123456789012", "strong"],
		["Abc123!@", "strong"],
		["Abc12345", "strong"],
	])("passwordStrength(%j) === %s", (pw, expected) => {
		expect(passwordStrength(pw)).toBe(expected);
	});

	it("validateEmail accepts valid emails and rejects empty/malformed", () => {
		expect(validateEmail("user@example.com")).toBeNull();
		for (const invalid of ["", "not-an-email", "missing@domain"]) {
			expect(validateEmail(invalid)).not.toBeNull();
		}
	});

	const thisYear = String(new Date().getFullYear());
	const futureYear = String(new Date().getFullYear() + 1);

	it.each<[string, string, string]>([
		["", "", ""],
		["1990", "6", "15"],
		[thisYear, "1", "1"],
		["2000", "2", "29"],
		["1990", "1", "31"],
	])("validateBirthday(%j, %j, %j) accepts valid/empty", (y, m, d) => {
		expect(validateBirthday(y, m, d)).toBeNull();
	});

	it.each<[string, string, string]>([
		["1990", "", ""],
		["1990", "6", ""],
		["", "", "15"],
		["abc", "6", "15"],
		["1990", "ab", "15"],
		["1990", "6", "xx"],
		["1899", "1", "1"],
		[futureYear, "1", "1"],
		["1990", "0", "1"],
		["1990", "13", "1"],
		["1990", "1", "0"],
		["1990", "2", "30"],
		["1999", "2", "29"],
		["1990", "4", "31"],
	])("validateBirthday(%j, %j, %j) rejects invalid/partial", (y, m, d) => {
		expect(validateBirthday(y, m, d)).not.toBeNull();
	});

	it("validateQQ and validateSite accept optional/valid values and reject invalid", () => {
		for (const valid of ["", "12345", "123456789"]) expect(validateQQ(valid)).toBeNull();
		for (const invalid of ["abc123", "1234"]) expect(validateQQ(invalid)).not.toBeNull();

		for (const valid of ["", "https://example.com", "http://example.com"]) {
			expect(validateSite(valid)).toBeNull();
		}
		for (const invalid of ["not-a-url", "ftp://files.example.com"]) {
			expect(validateSite(invalid)).not.toBeNull();
		}
	});
});

describe("canSubmitRegister", () => {
	it.each<[string, Partial<RegisterState>, boolean]>([
		["all valid with education", {}, true],
		["valid birthday", { birthYear: "1990", birthMonth: "6", birthDay: "15" }, true],
		["invalid username", { username: "a" }, false],
		["password too short", { password: "12345", confirmPassword: "12345" }, false],
		["mismatched passwords", { confirmPassword: "654321" }, false],
		["empty email", { email: "" }, false],
		["invalid email", { email: "not-email" }, false],
		["empty graduateSchool", { graduateSchool: "" }, false],
		["empty campus", { campus: "" }, false],
		["partial birthday", { birthYear: "1990", birthMonth: "", birthDay: "" }, false],
		["non-numeric QQ", { qq: "abc" }, false],
		["invalid site URL", { site: "not-a-url" }, false],
	])("%s -> %s", (_label, overrides, expected) => {
		expect(canSubmitRegister(regState(overrides))).toBe(expected);
	});
});

describe("buildRegisterProfile", () => {
	const blank = { graduateSchool: "", campus: "" };

	it.each<[string, Partial<RegisterState>, Record<string, unknown> | undefined]>([
		["all defaults", blank, undefined],
		["non-zero gender", { ...blank, gender: 1 }, { gender: 1 }],
		["trimmed campus", { ...blank, campus: " 同济大学 " }, { campus: "同济大学" }],
		[
			"numeric birthday",
			{ ...blank, birthYear: "1990", birthMonth: "6", birthDay: "15" },
			{ birthYear: 1990, birthMonth: 6, birthDay: 15 },
		],
		["non-numeric birthday ignored", { ...blank, birthYear: "abc" }, undefined],
		[
			"multiple trimmed string fields",
			{ ...blank, bio: " Hello ", qq: "12345", site: "https://example.com" },
			{ bio: "Hello", qq: "12345", site: "https://example.com" },
		],
		["empty/whitespace strings excluded", { ...blank, bio: "", interest: "   " }, undefined],
	])("%s", (_label, overrides, expected) => {
		expect(buildRegisterProfile(regState(overrides))).toEqual(expected);
	});
});

describe("registerErrorMessage", () => {
	it.each<[string | null | undefined, string | null]>([
		[null, null],
		[undefined, null],
		["", null],
		["USERNAME_TAKEN", "该用户名已被注册"],
		["USERNAME_BANNED", "用户名包含违禁词"],
		["RATE_LIMITED", "注册太频繁，请稍后再试"],
		["EMAIL_ALREADY_IN_USE", "该邮箱已被其他账户绑定"],
		["SOMETHING_UNKNOWN", "注册失败，请重试"],
	])("maps %j -> %j", (code, expected) => {
		expect(registerErrorMessage(code)).toBe(expected);
	});
});
