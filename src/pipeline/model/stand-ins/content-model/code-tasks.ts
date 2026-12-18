import { z } from "zod";
import {
  CODE_TASK_LANGUAGES,
  type CodeCheck,
  type CodeTaskLanguage,
  codeCheck,
} from "../../../../../contracts/course/question-forms.ts";
import { decodeOr } from "../../../../framework/json-object.ts";
import { checkLine } from "../../../questions/code-task.ts";
import type { ModelRequest } from "../../types.ts";
import { between, fencedAfter } from "./prompt-read.ts";

const PLANNED = /^(q[1-9]\d*): code task in (html|css|javascript)\. Tests: (a[1-9]\d*)/gm;
const ATOM_CODE = /^(a[1-9]\d*) \([^)]*\): (.+)\n {2}Exact notation \(code\): (.+)$/gm;
const TAG = /^[a-z][a-z0-9]*$/;
const OPEN_TAG = /<([a-z][a-z0-9]*)[\s>]/g;
const SIMPLE_ELEMENT = /<([a-z][a-z0-9]*)>([^<]+)<\/\1>/;
const CSS_RULE = /^([a-z][a-z0-9]*) \{ ([a-z-]+): ([^;]+); \}$/;
const RETURNS = /function ([A-Za-z_$][\w$]*)\([^)]*\) \{ return ([^;]+); \}/;
const SAMPLE_TEXT = "Sample text";
const LANGUAGE_NAMES: Readonly<Record<CodeTaskLanguage, string>> = {
  html: "HTML",
  css: "CSS",
  javascript: "JavaScript",
};

interface Atom {
  readonly statement: string;
  readonly code: string;
}

interface Files {
  readonly html: string;
  readonly css: string;
  readonly js: string;
}

interface Task {
  readonly starter: Files;
  readonly solution: Files;
  readonly checks: readonly CodeCheck[];
}

const blank: Files = { html: "", css: "", js: "" };

function codeAtoms(block: string): Map<string, Atom> {
  return new Map(
    [...block.matchAll(ATOM_CODE)].map((match) => [
      match[1] ?? "",
      { statement: match[2] ?? "", code: match[3] ?? "" },
    ]),
  );
}

function htmlTask(code: string): Task {
  const counts = new Map<string, number>();
  for (const match of code.matchAll(OPEN_TAG)) {
    const tag = match[1] ?? "";
    counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  const simple = SIMPLE_ELEMENT.exec(code);
  const text: CodeCheck[] =
    simple === null
      ? []
      : [{ kind: "text", selector: simple[1] ?? "", expect: (simple[2] ?? "").trim() }];
  return {
    starter: blank,
    solution: { ...blank, html: code },
    checks: [
      ...[...counts]
        .slice(0, 2)
        .map(([selector, expect]): CodeCheck => ({ kind: "count", selector, expect })),
      ...text,
    ],
  };
}

function cssTask(code: string): Task {
  const rule = CSS_RULE.exec(code.trim());
  const selector = rule?.[1] ?? "p";
  const html = `<${selector}>${SAMPLE_TEXT}</${selector}>`;
  return {
    starter: { ...blank, html },
    solution: { ...blank, html, css: code },
    checks: [
      {
        kind: "style",
        selector,
        property: rule?.[2] ?? "color",
        expect: (rule?.[3] ?? "unset").trim(),
      },
    ],
  };
}

function jsTask(code: string): Task {
  const found = RETURNS.exec(code);
  const answer = (found?.[2] ?? "null").trim();
  return {
    starter: blank,
    solution: { ...blank, js: code },
    checks: [
      {
        kind: "returns",
        fn: found?.[1] ?? "answer",
        args: [],
        expect: z.json().catch(null).parse(decodeOr(answer, answer)),
      },
    ],
  };
}

const TASKS: Readonly<Record<CodeTaskLanguage, (code: string) => Task>> = {
  html: htmlTask,
  css: cssTask,
  javascript: jsTask,
};

function written(check: CodeCheck) {
  const empty = { selector: "", property: "", expect: "", fn: "", args: [] };
  if (check.kind === "count") return { ...empty, ...check, expect: String(check.expect) };
  if (check.kind === "style") return { ...empty, ...check };
  if (check.kind === "text") return { ...empty, ...check, selector: check.selector ?? "" };
  return { ...empty, ...check, expect: JSON.stringify(check.expect) };
}

export const writeCodeTasks = (request: ModelRequest) => {
  const atoms = codeAtoms(fencedAfter(request.user, "Atoms:"));
  const plan = between(request.user, "Planned code tasks:", "Objections to fix:");
  return {
    tasks: [...plan.matchAll(PLANNED)].map((planned) => {
      const language = z.enum(CODE_TASK_LANGUAGES).catch("html").parse(planned[2]);
      const atom = atoms.get(planned[3] ?? "") ?? { statement: "", code: "" };
      const task = TASKS[language](atom.code);
      return {
        item: planned[1] ?? "",
        stem: `Write ${LANGUAGE_NAMES[language]} so that ${task.checks.map(checkLine).join(", and ")}.`,
        starter: task.starter,
        solution: task.solution,
        checks: task.checks.map(written),
        explanation: `Stand-in task. ${atom.statement}`,
      };
    }),
  };
};

const CHECKS_AS_DATA = /Checks as data: (\[.*\])$/m;

function checksIn(text: string): CodeCheck[] {
  const found = CHECKS_AS_DATA.exec(text);
  if (found === null) return [];
  try {
    return z
      .array(codeCheck)
      .catch([])
      .parse(JSON.parse(found[1] ?? "[]"));
  } catch {
    return [];
  }
}

function elementsFor(checks: readonly CodeCheck[]): Map<string, string[]> {
  const elements = new Map<string, string[]>();
  for (const check of checks) {
    if (check.kind === "count" && TAG.test(check.selector)) {
      elements.set(
        check.selector,
        Array.from({ length: check.expect }, () => SAMPLE_TEXT),
      );
    }
  }
  const ensure = (tag: string) => {
    const list = elements.get(tag) ?? [SAMPLE_TEXT];
    elements.set(tag, list);
    return list;
  };
  for (const check of checks) {
    if (check.kind === "text") {
      const tag = check.selector !== undefined && TAG.test(check.selector) ? check.selector : "p";
      ensure(tag)[0] = check.expect;
    }
    if (check.kind === "style" && TAG.test(check.selector)) ensure(check.selector);
  }
  return elements;
}

export const solveCodeTask = (request: ModelRequest) => {
  const checks = checksIn(request.user);
  const html = [...elementsFor(checks)]
    .flatMap(([tag, texts]) => texts.map((text) => `<${tag}>${text}</${tag}>`))
    .join(" ");
  const css = checks.flatMap((check) =>
    check.kind === "style" ? [`${check.selector} { ${check.property}: ${check.expect}; }`] : [],
  );
  const js = checks.flatMap((check) =>
    check.kind === "returns"
      ? [`function ${check.fn}() { return ${JSON.stringify(check.expect)}; }`]
      : [],
  );
  return {
    html,
    css: css.join("\n"),
    js: js.join("\n"),
    outsideInstruction: false,
    note: "Stand-in solver: code built from the checks.",
  };
};
