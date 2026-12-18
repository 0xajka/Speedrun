import { describe, expect, it } from "vitest";
import { z } from "zod";
import { codeTaskKey } from "../../../contracts/course/question-forms.ts";
import {
  type CodeRunner,
  codeKeyRecord,
  codeTaskLanguage,
  codeTaskOf,
  proveCodeTask,
} from "./code-task.ts";
import type { CodeTaskKey, PlanItem } from "./types.ts";

const PLAN: PlanItem = {
  id: "code:a",
  type: "code",
  form: null,
  atomIds: ["a"],
  sources: [],
  contrast: null,
  disputed: false,
};

const empty = { html: "", css: "", js: "" };
const none = { selector: "", property: "", expect: "", fn: "", args: [] };

const record = (overrides: Record<string, unknown> = {}) => ({
  item: "q1",
  stem: "Make every paragraph red.",
  starter: { ...empty, html: "<p>Hi</p>" },
  solution: { ...empty, html: "<p>Hi</p>", css: "p { color: red; }" },
  checks: [{ ...none, kind: "style" as const, selector: "p", property: "color", expect: "red" }],
  explanation: "A colour rule on p turns every paragraph red.",
  ...overrides,
});

const SECTION_2_CHECK = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("count"), selector: z.string().min(1), expect: z.number().int() }),
  z.object({
    kind: z.literal("style"),
    selector: z.string().min(1),
    property: z.string().min(1),
    expect: z.string().min(1),
  }),
  z.object({ kind: z.literal("text"), selector: z.string().nullish(), expect: z.string().min(1) }),
  z.object({
    kind: z.literal("returns"),
    fn: z.string().regex(/^[A-Za-z_$][A-Za-z0-9_$]*$/),
    args: z.array(z.unknown()).default([]),
    expect: z.unknown(),
  }),
]);
const FILES = z.object({
  html: z.string().nullish(),
  css: z.string().nullish(),
  js: z.string().nullish(),
});
const SECTION_2_CODE_KEY = z
  .object({
    starter: FILES.optional(),
    files: FILES.optional(),
    checks: z.array(SECTION_2_CHECK).min(1),
    timeLimitMs: z.number().int().positive().optional(),
  })
  .refine((key) => key.starter !== undefined || key.files !== undefined);

describe("codeTaskLanguage", () => {
  it("runs only HTML, CSS and JavaScript", () => {
    const code = (text: string, language: string | null = null) => ({
      format: "code" as const,
      text,
      language,
    });
    expect(codeTaskLanguage(code("<p>Hi</p>"))).toBe("html");
    expect(codeTaskLanguage(code("p { color: red; }"))).toBe("css");
    expect(codeTaskLanguage(code("x", "js"))).toBe("javascript");
    expect(codeTaskLanguage(code("print(1)", "python"))).toBeNull();
    expect(codeTaskLanguage(code("print(1)"))).toBeNull();
    expect(codeTaskLanguage({ format: "latex", text: "x^2" })).toBeNull();
    expect(codeTaskLanguage(null)).toBeNull();
  });
});

describe("codeTaskOf", () => {
  it("turns the writer's record into a key the practice screen parses", () => {
    const task = codeTaskOf(
      record({
        checks: [
          { ...none, kind: "count", selector: "p", expect: "1" },
          { ...none, kind: "text", expect: "Hi" },
          { ...none, kind: "returns", fn: "add", args: [2, 3], expect: "5" },
        ],
        solution: { html: "<p>Hi</p>", css: "", js: "function add(a, b) { return a + b; }" },
      }),
      PLAN,
      "javascript",
    );
    if (typeof task === "string") throw new Error(task);
    const stored = codeKeyRecord(task.codeKey);
    expect(stored).toEqual({
      starter: { html: "<p>Hi</p>" },
      checks: [
        { kind: "count", selector: "p", expect: 1 },
        { kind: "text", expect: "Hi" },
        { kind: "returns", fn: "add", args: [2, 3], expect: 5 },
      ],
      timeLimitMs: 5000,
      solution: { html: "<p>Hi</p>", js: "function add(a, b) { return a + b; }" },
      language: "javascript",
    });
    expect(codeTaskKey.parse(stored)).toEqual(stored);
    expect(SECTION_2_CODE_KEY.safeParse(stored).success).toBe(true);
  });

  it("refuses a task that cannot be checked as data", () => {
    const refuse = (
      overrides: Record<string, unknown>,
      language: CodeTaskKey["language"] = "css",
    ) => {
      const made = codeTaskOf(record(overrides), PLAN, language);
      return typeof made === "string" ? made : null;
    };
    expect(refuse({ checks: [{ ...none, kind: "returns", fn: "f", expect: "not json" }] })).toBe(
      "a returns check's expect is not JSON: not json",
    );
    expect(refuse({ checks: [{ ...none, kind: "count", selector: "p", expect: "two" }] })).toBe(
      "a count check is not complete or not valid",
    );
    expect(refuse({ checks: [{ ...none, kind: "style", selector: "p", expect: "red" }] })).toBe(
      "a style check is not complete or not valid",
    );
    expect(refuse({ starter: { ...empty, html: "<p>Hi</p>", css: "p { color: red; }" } })).toBe(
      "the starter code is the same as the solution",
    );
    expect(
      refuse({ solution: { ...empty, html: "<p>Hi</p><script>alert(1)</script>", css: "p{}" } }),
    ).toBe("HTML must not hold a script tag: JavaScript goes in its own file");
    expect(refuse({ starter: { ...empty, html: '<p onclick="go()">Hi</p>' } })).toBe(
      "HTML must not hold inline event handlers: attach them in the JavaScript file",
    );
    const withScript = (js: string) => ({ solution: { ...empty, html: "<p>Hi</p>", js } });
    expect(refuse(withScript("const f = new Function('return 1');"), "javascript")).toBe(
      "JavaScript must not build code from text with eval or Function",
    );
    expect(refuse(withScript("eval('1 + 1');"), "javascript")).toBe(
      "JavaScript must not build code from text with eval or Function",
    );
    expect(refuse({}, "javascript")).toBe(
      "a javascript task's solution must be written in javascript",
    );
  });
});

describe("proveCodeTask", () => {
  const key: CodeTaskKey = {
    language: "html",
    starter: { html: "" },
    solution: { html: "<h1>Shop</h1>" },
    checks: [{ kind: "count", selector: "h1", expect: 1 }],
    timeLimitMs: 5000,
  };
  const runs =
    (solution: boolean, starter: boolean): CodeRunner =>
    async (code) => {
      const passed = code.html === key.solution.html ? solution : starter;
      return { status: passed ? "passed" : "failed", checks: [passed] };
    };

  it("keeps a task only when the solution passes and the starter fails a check", async () => {
    expect(await proveCodeTask(key, runs(true, false))).toBeNull();
    expect(await proveCodeTask(key, runs(false, false))).toBe(
      "the reference solution fails check 1",
    );
    expect(await proveCodeTask(key, runs(true, true))).toBe(
      "the starter code already passes every check, so the task tests nothing",
    );
    const stopped: CodeRunner = async () => ({ status: "stopped", reason: "time-limit" });
    expect(await proveCodeTask(key, stopped)).toBe(
      "the reference solution did not finish in the closed browser (time-limit)",
    );
  });

  it("hands the stored time limit to every run", async () => {
    const limits: (number | undefined)[] = [];
    const run: CodeRunner = async (code, _checks, limit) => {
      limits.push(limit);
      const passed = code.html === key.solution.html;
      return { status: passed ? "passed" : "failed", checks: [passed] };
    };
    await proveCodeTask({ ...key, timeLimitMs: 4321 }, run);
    expect(limits).toEqual([4321, 4321]);
  });
});
