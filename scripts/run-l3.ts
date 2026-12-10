#!/usr/bin/env bun

import { L3_API_KEY, L3_JWT_SECRET, L3_WORKER_URL } from "./lib/l3-local-worker";
import { runL3Suite } from "./lib/l3-runner";
import { TEST_WORKER_VARS } from "./lib/test-worker-vars";

const TEST_PORT = 27031;
const BASE_URL = `http://localhost:${TEST_PORT}`;

const FORUM_PREWARM_ROUTES = [
	"/",
	"/login",
	"/register",
	"/forums/1",
	"/forums/114",
	"/threads/1",
	"/users/100",
	"/me",
	"/checkin",
	"/search",
	"/digest",
	"/messages",
] as const;

runL3Suite({
	label: "L3 forum",
	appDir: "apps/web",
	port: TEST_PORT,
	prewarmRoutes: FORUM_PREWARM_ROUTES,
	defaultSpecArg: "tests/e2e/bdd/[^/]+\\.spec\\.ts$",
	serverEnv: {
		NODE_ENV: "test",
		WORKER_API_URL: L3_WORKER_URL,
		FORUM_API_KEY: L3_API_KEY,
		WEB_STATISTICS_WRITE_KEY: TEST_WORKER_VARS.WEB_STATISTICS_WRITE_KEY,
		AUTH_SECRET: L3_JWT_SECRET,
		JWT_SECRET: L3_JWT_SECRET,
		// Force HTTP mode so Auth.js writes unprefixed `authjs.session-token`
		// matching the L3 fixtures instead of `__Secure-authjs.session-token`.
		AUTH_URL: BASE_URL,
	},
});
