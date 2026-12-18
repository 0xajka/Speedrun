import { z } from "zod";

const QUESTION_TYPES = ["choice", "written", "number", "code"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const CODE_TASK_LANGUAGES = ["html", "css", "javascript"] as const;
export type CodeTaskLanguage = (typeof CODE_TASK_LANGUAGES)[number];

export const CODE_CHECK_KINDS = ["count", "style", "text", "returns"] as const;

export const CODE_TIME_LIMIT_MS = 5000;
const MAX_CODE_TIME_LIMIT_MS = 10_000;
const MAX_CODE_FILE = 20_000;
const MAX_CHECKS = 12;

const selector = z.string().trim().min(1).max(500);
const functionName = z.string().regex(/^[A-Za-z_$][A-Za-z0-9_$]{0,99}$/);

export const codeCheck = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("count"), selector, expect: z.number().int().min(0) }),
  z.strictObject({
    kind: z.literal("style"),
    selector,
    property: z.string().trim().min(1).max(100),
    expect: z.string().trim().min(1).max(500),
  }),
  z.strictObject({
    kind: z.literal("text"),
    selector: selector.optional(),
    expect: z.string().trim().min(1).max(2000),
  }),
  z.strictObject({
    kind: z.literal("returns"),
    fn: functionName,
    args: z.array(z.json()).max(20),
    expect: z.json(),
  }),
]);
export type CodeCheck = z.infer<typeof codeCheck>;

const codeFile = z.string().max(MAX_CODE_FILE);

const codeFiles = z.strictObject({
  html: codeFile.optional(),
  css: codeFile.optional(),
  js: codeFile.optional(),
});
export type CodeFiles = z.infer<typeof codeFiles>;

export const codeTaskKey = z.strictObject({
  starter: codeFiles,
  checks: z.array(codeCheck).min(1).max(MAX_CHECKS),
  timeLimitMs: z.number().int().positive().max(MAX_CODE_TIME_LIMIT_MS).optional(),
  solution: codeFiles,
  language: z.enum(CODE_TASK_LANGUAGES),
});

const choiceOption = z.strictObject({
  id: z.string().min(1),
  text: z.string().min(1),
  whyWrong: z.string().min(1).nullable(),
  sourceAtomId: z.string().min(1).nullable(),
});

const choiceOptions = z
  .array(choiceOption)
  .min(2)
  .max(4)
  .refine((options) => options.filter((option) => option.whyWrong === null).length === 1, {
    message: "exactly one option has no whyWrong: the key",
  });

const writtenKey = z.strictObject({ modelAnswer: z.string().min(1) });

const rubricLines = z
  .array(z.strictObject({ atomId: z.string().min(1), statement: z.string().min(1) }))
  .min(1);

const numberKey = z.strictObject({
  formula: z.string().min(1),
  unit: z.string(),
  tolerance: z.number().min(0),
  template: z.string().min(1),
  variants: z
    .array(z.strictObject({ givens: z.record(z.string(), z.number()), key: z.number() }))
    .min(1),
});

export const storedQuestion = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("choice"),
    options: choiceOptions,
    key: z.string().min(1),
    rubric: z.null(),
  }),
  z.strictObject({
    type: z.literal("written"),
    options: z.null(),
    key: writtenKey,
    rubric: rubricLines,
  }),
  z.strictObject({
    type: z.literal("number"),
    options: z.null(),
    key: numberKey,
    rubric: z.null(),
  }),
  z.strictObject({
    type: z.literal("code"),
    options: z.null(),
    key: codeTaskKey,
    rubric: z.null(),
  }),
]);
