import { afterEach, beforeEach } from "bun:test";
import { flushCurrentTestCtx, setCurrentTestCtx } from "./env";

beforeEach(() => {
	setCurrentTestCtx();
});

afterEach(async () => {
	await flushCurrentTestCtx();
});
