import { mock } from "bun:test";
import { configure } from "@testing-library/react";

mock.module("server-only", () => ({}));

configure({
	asyncUtilTimeout: 5000,
});
