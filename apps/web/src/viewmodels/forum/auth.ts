export function canSubmitLogin(username: string, password: string): boolean {
	return username.trim().length > 0 && password.trim().length > 0;
}

export function loginErrorMessage(errorCode: string | null | undefined): string | null {
	if (!errorCode) return null;
	switch (errorCode) {
		case "CredentialsSignin":
			return "用户名或密码错误";
		case "AccessDenied":
			return "账号已被禁用";
		default:
			return "登录失败，请重试";
	}
}
