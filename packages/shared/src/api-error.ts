export interface ApiErrorData {
	code: string;
	message: string;
	details?: Record<string, unknown>;
}

export class ApiError extends Error {
	readonly status: number;
	readonly code: string;
	readonly details?: Record<string, unknown>;
	rawBody?: unknown;

	constructor(status: number, data: ApiErrorData);
	constructor(status: number, code: string, message: string);
	constructor(status: number, dataOrCode: ApiErrorData | string, message?: string) {
		if (typeof dataOrCode === "string") {
			super(message ?? dataOrCode);
			this.status = status;
			this.code = dataOrCode;
		} else {
			super(dataOrCode.message);
			this.status = status;
			this.code = dataOrCode.code;
			this.details = dataOrCode.details;
		}
		this.name = "ApiError";
	}
}
