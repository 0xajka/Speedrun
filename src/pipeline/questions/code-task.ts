import { z } from "zod";
import {
  CODE_CHECK_KINDS,
  CODE_TIME_LIMIT_MS,
  type CodeCheck,
  type CodeFiles,
  type CodeTaskLanguage,
  codeCheck,
} from "../../../contracts/course/question-forms.ts";
import { toolFor } from "../atoms/records.ts";
import type { JsonValue } from "../store/types.ts";
import type { CodeTaskDraft, CodeTaskKey, PlanItem, QuestionAtom } from "./types.ts";

const MAX_TASK_CHECKS = 8;
const SCRIPT_TAG = /<\s*script\b/iu;
const INLINE_HANDLER = /<[^>]*\son[a-z]+\s*=/iu;
const DYNAMIC_CODE = /\beval\s*\(|\bnew\s+Function\b|\bFunction\s*\(|\.setAttribute\(\s*["']on/u;

const LANGUAGES: Readonly<Record<string, CodeTaskLanguage>> = {
  html: "html",
  css: "css",
  javascript: "javascript",
  js: "javascript",
};

const LOOKS_LIKE_HTML = /^\s*</u;
const LOOKS_LIKE_CSS = /^[^{}<>]+\{[^{}]*:[^{}]*\}/u;

export function codeTaskLanguage(notation: QuestionAtom["notation"]): CodeTaskLanguage | null {
  if (notation === null || notation.format !== "code") return null;
  const named = notation.language?.trim().toLowerCase() ?? "";
  if (named !== "" && named !== "plaintext") return LANGUAGES[named] ?? null;
  if (LOOKS_LIKE_HTML.test(notation.text)) return "html";
  return LOOKS_LIKE_CSS.test(notation.text.trim()) ? "css" : null;
}

const text = z.string().trim().min(1);
const files = z.object({ html: z.string(), css: z.string(), js: z.string() });
const scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);

const checkWrite = z.object({
  kind: z.enum(CODE_CHECK_KINDS),
  selector: z.string(),
  property: z.string(),
  expect: z.string(),
  fn: z.string(),
  args: z.array(scalar).max(10),
});

const taskWrite = z.object({
  item: text,
  stem: text,
  starter: files,
  solution: files,
  checks: z.array(checkWrite).min(1).max(MAX_TASK_CHECKS),
  explanation: text,
});

export const codeTaskRecord = z.object({ tasks: z.array(taskWrite) });
export type CodeTaskRecord = z.infer<typeof codeTaskRecord>;
export const codeTaskTool = toolFor(
  "code_tasks",
  "The code tasks written for the planned items",
  codeTaskRecord,
);

export const codeSolveRecord = z.object({
  html: z.string(),
  css: z.string(),
  js: z.string(),
  outsideInstruction: z.boolean(),
  note: z.string(),
});
export const codeSolveTool = toolFor(
  "solve_code",
  "Your own code for the task, written from the atoms",
  codeSolveRecord,
);

export function filesOf(written: z.infer<typeof files>): CodeFiles {
  const kept = (value: string) => (value.trim() === "" ? undefined : value);
  return {
    ...(kept(written.html) === undefined ? {} : { html: written.html }),
    ...(kept(written.css) === undefined ? {} : { css: written.css }),
    ...(kept(written.js) === undefined ? {} : { js: written.js }),
  };
}

function parsedExpect(raw: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false };
  }
}

function candidateOf(written: z.infer<typeof checkWrite>): unknown {
  const selector = written.selector.trim();
  if (written.kind === "count") {
    return { kind: "count", selector, expect: Number(written.expect.trim()) };
  }
  if (written.kind === "style") {
    return { kind: "style", selector, property: written.property.trim(), expect: written.expect };
  }
  if (written.kind === "text") {
    return selector === ""
      ? { kind: "text", expect: written.expect }
      : { kind: "text", selector, expect: written.expect };
  }
  const expect = parsedExpect(written.expect);
  return expect.ok
    ? { kind: "returns", fn: written.fn.trim(), args: written.args, expect: expect.value }
    : null;
}

function checkOf(written: z.infer<typeof checkWrite>): CodeCheck | string {
  const candidate = candidateOf(written);
  if (candidate === null) return `a returns check's expect is not JSON: ${written.expect}`;
  const parsed = codeCheck.safeParse(candidate);
  return parsed.success ? parsed.data : `a ${written.kind} check is not complete or not valid`;
}

const hasCode = (code: CodeFiles) =>
  [code.html, code.css, code.js].some((part) => part !== undefined && part.trim() !== "");

const sameCode = (a: CodeFiles, b: CodeFiles) =>
  (a.html ?? "").trim() === (b.html ?? "").trim() &&
  (a.css ?? "").trim() === (b.css ?? "").trim() &&
  (a.js ?? "").trim() === (b.js ?? "").trim();

const FILE_OF: Readonly<Record<CodeTaskLanguage, keyof CodeFiles>> = {
  html: "html",
  css: "css",
  javascript: "js",
};

function filesProblem(key: CodeTaskKey): string | null {
  if (!hasCode(key.solution)) return "the reference solution is empty";
  if ((key.solution[FILE_OF[key.language]] ?? "").trim() === "") {
    return `a ${key.language} task's solution must be written in ${key.language}`;
  }
  if (
    [key.solution.html, key.starter.html].some(
      (html) => html !== undefined && SCRIPT_TAG.test(html),
    )
  ) {
    return "HTML must not hold a script tag: JavaScript goes in its own file";
  }
  const files = [key.solution, key.starter];
  if (files.some((code) => code.html !== undefined && INLINE_HANDLER.test(code.html))) {
    return "HTML must not hold inline event handlers: attach them in the JavaScript file";
  }
  if (files.some((code) => code.js !== undefined && DYNAMIC_CODE.test(code.js))) {
    return "JavaScript must not build code from text with eval or Function";
  }
  if (key.checks.some((check) => check.kind === "returns") && (key.solution.js ?? "") === "") {
    return "a returns check needs JavaScript in the solution";
  }
  return sameCode(key.starter, key.solution)
    ? "the starter code is the same as the solution"
    : null;
}

export function codeTaskOf(
  record: CodeTaskRecord["tasks"][number],
  plan: PlanItem,
  language: CodeTaskLanguage,
): CodeTaskDraft | string {
  const checks: CodeCheck[] = [];
  for (const written of record.checks) {
    const check = checkOf(written);
    if (typeof check === "string") return check;
    checks.push(check);
  }
  const codeKey: CodeTaskKey = {
    language,
    starter: filesOf(record.starter),
    solution: filesOf(record.solution),
    checks,
    timeLimitMs: CODE_TIME_LIMIT_MS,
  };
  const problem = filesProblem(codeKey);
  if (problem !== null) return problem;
  return { type: "code", plan, stem: record.stem, explanation: record.explanation, codeKey };
}

type CodeRun =
  | { readonly status: "passed" | "failed"; readonly checks: readonly boolean[] }
  | { readonly status: "stopped"; readonly reason: string };

export type CodeRunner = (
  code: CodeFiles,
  checks: readonly CodeCheck[],
  timeLimitMs?: number,
) => Promise<CodeRun>;

const failing = (run: { checks: readonly boolean[] }) =>
  run.checks.flatMap((passed, index) => (passed ? [] : [String(index + 1)])).join(", ");

export async function proveCodeTask(key: CodeTaskKey, run: CodeRunner): Promise<string | null> {
  const solved = await run(key.solution, key.checks, key.timeLimitMs);
  if (solved.status === "stopped") {
    return `the reference solution did not finish in the closed browser (${solved.reason})`;
  }
  if (solved.status === "failed") return `the reference solution fails check ${failing(solved)}`;
  const started = await run(key.starter, key.checks, key.timeLimitMs);
  if (started.status === "stopped") {
    return `the starter code did not finish in the closed browser (${started.reason})`;
  }
  return started.status === "passed"
    ? "the starter code already passes every check, so the task tests nothing"
    : null;
}

const shown = (value: unknown) => JSON.stringify(value);

export function checkLine(check: CodeCheck): string {
  if (check.kind === "count") return `the page has exactly ${check.expect} ${check.selector}`;
  if (check.kind === "style") return `${check.selector} has ${check.property} ${check.expect}`;
  if (check.kind === "text") {
    return `${check.selector ?? "the page"} shows the text ${shown(check.expect)}`;
  }
  return `${check.fn}(${check.args.map(shown).join(", ")}) returns ${shown(check.expect)}`;
}

function filesRecord(files: CodeFiles): Record<string, string> {
  return Object.fromEntries(
    (["html", "css", "js"] as const).flatMap((name) => {
      const value = files[name];
      return value === undefined ? [] : [[name, value]];
    }),
  );
}

function checkRecord(check: CodeCheck): JsonValue {
  if (check.kind === "count") {
    return { kind: check.kind, selector: check.selector, expect: check.expect };
  }
  if (check.kind === "style") {
    return {
      kind: check.kind,
      selector: check.selector,
      property: check.property,
      expect: check.expect,
    };
  }
  if (check.kind === "text") {
    return check.selector === undefined
      ? { kind: check.kind, expect: check.expect }
      : { kind: check.kind, selector: check.selector, expect: check.expect };
  }
  return { kind: check.kind, fn: check.fn, args: check.args, expect: check.expect };
}

export function codeKeyRecord(key: CodeTaskKey) {
  return {
    starter: filesRecord(key.starter),
    checks: key.checks.map(checkRecord),
    timeLimitMs: key.timeLimitMs,
    solution: filesRecord(key.solution),
    language: key.language,
  };
}
