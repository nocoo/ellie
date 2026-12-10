export interface ProfileSelectOption {
	value: string;
	label: string;
}

export const IDENTITY_OPTIONS: ProfileSelectOption[] = [
	{ value: "", label: "请选择" },
	{ value: "校内人士", label: "校内人士" },
	{ value: "已毕业校友", label: "已毕业校友" },
	{ value: "校外人士", label: "校外人士" },
];

export const CAMPUS_OPTIONS: ProfileSelectOption[] = [
	{ value: "", label: "请选择校区" },
	{ value: "四平路校区", label: "四平路校区" },
	{ value: "嘉定校区", label: "嘉定校区" },
	{ value: "沪西校区", label: "沪西校区" },
	{ value: "沪北校区", label: "沪北校区" },
	{ value: "其他校区", label: "其他校区" },
	{ value: "校外人士", label: "校外人士" },
];
