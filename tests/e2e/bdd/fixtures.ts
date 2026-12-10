import { test as baseTest, expect } from "../fixtures/base";

export function emptyDataGate(count: number, what: string): { skip: boolean; reason: string } {
	return count === 0
		? { skip: true, reason: `Test DB has no ${what}; seed required.` }
		: { skip: false, reason: "" };
}

export { baseTest as test, expect };
