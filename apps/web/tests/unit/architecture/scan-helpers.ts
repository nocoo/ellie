import { readdir, stat } from "node:fs/promises";
import { join, relative, sep } from "node:path";

export const SRC_ROOT = new URL("../../../src", import.meta.url).pathname;

export interface Violation {
	file: string;
	rule: string;
	lines: number[];
}

const TEST_FILE_RE = /(^|\/)(tests|__tests__)\//;
const TEST_BASENAME_RE = /\.(test|spec)\.tsx?$/;

export function toPosix(p: string): string {
	return sep === "/" ? p : p.split(sep).join("/");
}

export async function* walk(dir: string): AsyncGenerator<string> {
	for (const entry of await readdir(dir)) {
		const full = join(dir, entry);
		const s = await stat(full);
		if (s.isDirectory()) yield* walk(full);
		else if (s.isFile()) yield full;
	}
}

export function isCandidateFile(relPosix: string): boolean {
	return (
		(relPosix.endsWith(".ts") || relPosix.endsWith(".tsx")) &&
		!relPosix.endsWith(".d.ts") &&
		!TEST_FILE_RE.test(relPosix) &&
		!TEST_BASENAME_RE.test(relPosix)
	);
}

export async function* walkSourceFiles(
	dir = SRC_ROOT,
	predicate: (relPosix: string) => boolean = isCandidateFile,
): AsyncGenerator<{ abs: string; rel: string }> {
	for await (const abs of walk(dir)) {
		const rel = toPosix(relative(SRC_ROOT, abs));
		if (predicate(rel)) yield { abs, rel };
	}
}

type Mode = "code" | "line-comment" | "block-comment" | "string-single" | "string-double";

interface Step {
	emit: string;
	advance: number;
	mode: Mode;
}

const CODE_TRANSITIONS: Record<string, Step> = {
	"//": { mode: "line-comment", emit: "  ", advance: 2 },
	"/*": { mode: "block-comment", emit: "  ", advance: 2 },
	"'": { mode: "string-single", emit: " ", advance: 1 },
	'"': { mode: "string-double", emit: " ", advance: 1 },
};

function stepQuoted(c: string, next: string, mode: Mode, terminator: string): Step {
	if (c === "\\" && next !== "") return { emit: next === "\n" ? "  \n" : "  ", advance: 2, mode };
	if (c === terminator) return { emit: " ", advance: 1, mode: "code" };
	return { emit: c === "\n" ? "\n" : " ", advance: 1, mode };
}

function nextStep(mode: Mode, c: string, next: string): Step {
	if (mode === "code") {
		return CODE_TRANSITIONS[c + next] ?? CODE_TRANSITIONS[c] ?? { emit: c, advance: 1, mode };
	}
	if (mode === "line-comment") {
		return c === "\n" ? { emit: "\n", advance: 1, mode: "code" } : { emit: " ", advance: 1, mode };
	}
	if (mode === "block-comment") {
		if (c === "*" && next === "/") return { emit: "  ", advance: 2, mode: "code" };
		return { emit: c === "\n" ? "\n" : " ", advance: 1, mode };
	}
	return stepQuoted(c, next, mode, mode === "string-single" ? "'" : '"');
}

// Preserves line numbers and intentionally leaves template literals unstripped so
// interpolated calls (e.g. `${fetch(...)}`) are still caught.
export function stripCommentsAndStrings(src: string): string {
	const out: string[] = [];
	let mode: Mode = "code";
	for (let i = 0; i < src.length; ) {
		const step = nextStep(mode, src[i], i + 1 < src.length ? src[i + 1] : "");
		out.push(step.emit);
		i += step.advance;
		mode = step.mode;
	}
	return out.join("");
}

export function findLines(
	text: string,
	predicate: (line: string, index: number) => boolean,
): number[] {
	const lines: number[] = [];
	const all = text.split("\n");
	for (let i = 0; i < all.length; i += 1) {
		if (predicate(all[i], i)) lines.push(i + 1);
	}
	return lines;
}

export function findIdentifierLines(stripped: string, ident: string): number[] {
	const re = new RegExp(`\\b${ident}\\b`);
	return findLines(stripped, (line) => re.test(line));
}
