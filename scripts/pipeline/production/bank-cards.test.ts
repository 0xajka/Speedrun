import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import type { BankedQuestion } from "../../../src/pipeline/questions/bank.ts";
import type { QuestionDraft } from "../../../src/pipeline/questions/types.ts";
import { sha256 } from "../../../src/pipeline/run/inputs-hash.ts";
import { writeJsonAtomic } from "../../../src/pipeline/run/json-file.ts";
import { inspectProduction } from "./inspect.ts";
import { makeDeck } from "./practice.ts";

const lesson = {
  parts: [
    { id: "ruler", start: 1, end: 12, practice: null },
    { id: "scale", start: 13, end: 26, practice: null },
  ],
  facts: [
    { id: "ruler#1", atom: "length" },
    { id: "scale#1", atom: "double" },
    { id: "scale#2", atom: "multiply" },
  ],
};
const plan = {
  id: "item",
  type: "choice",
  form: null,
  atomIds: ["length"],
  sources: [],
  contrast: null,
  disputed: false,
} as const;
const explanation = "Two copies have twice the length.";

function banked(draft: QuestionDraft): BankedQuestion {
  return {
    draft,
    madeBy: "anthropic",
    checkedBy: "openai",
    writtenBy: "writer",
    giveawayRisk: false,
  };
}

const choice = banked({
  plan,
  type: "choice",
  stem: "How long is a pair of three-inch strips?",
  explanation,
  options: [
    {
      id: "A",
      text: "Three inches",
      whyWrong: "That measures one strip.",
      sourceAtomId: "mistake",
    },
    { id: "B", text: "Six inches", whyWrong: null, sourceAtomId: null },
  ],
  key: "B",
});
const written = banked({
  plan: { ...plan, type: "written", atomIds: ["length", "double", "multiply"] },
  type: "written",
  stem: "Explain how to double a length.",
  explanation,
  modelAnswer: "Lay two equal strips end to end.",
  rubric: [{ atomId: "double", statement: "Count both lengths." }],
});
const number = banked({
  plan: { ...plan, type: "number" },
  type: "number",
  stem: "Double 7.",
  explanation,
  numberKey: {
    formula: "x * 2",
    unit: "cm",
    tolerance: 0.1,
    template: "Double {x}.",
    variants: [
      { givens: { x: 7 }, key: 14 },
      { givens: { x: 9 }, key: 18 },
    ],
  },
});
const code = banked({
  plan: { ...plan, type: "code" },
  type: "code",
  stem: "Complete the function.",
  explanation,
  codeKey: {
    language: "javascript",
    starter: { js: "function double(x) {}" },
    solution: { js: "function double(x) { return 2*x; }" },
    checks: [{ kind: "returns", fn: "double", args: [12], expect: 24 }],
    timeLimitMs: 5000,
  },
});

it("projects answer-free prompts while keeping every grading target on the solution side", () => {
  const deck = makeDeck(lesson, [], new Map(), [choice, written, number, code]);
  const text = makeDeck({ parts: null, facts: lesson.facts }, [], new Map(), [
    choice,
    written,
    number,
    code,
  ]);
  expect(text.questions).toEqual(deck.questions);
  expect(text.answers.map((entry) => entry.review)).toEqual([[], [], [], []]);
  expect(deck.questions).toEqual([
    {
      id: "b1",
      type: "choice",
      question: choice.draft.stem,
      options: [
        { id: "A", text: "Three inches" },
        { id: "B", text: "Six inches" },
      ],
    },
    { id: "b2", type: "written", question: written.draft.stem },
    { id: "b3", type: "number", question: number.draft.stem, unit: "cm" },
    {
      id: "b4",
      type: "code",
      question: code.draft.stem,
      language: "javascript",
      starter: { js: "function double(x) {}" },
    },
  ]);
  expect(deck.answers).toMatchObject([
    {
      id: "b1",
      key: "B",
      feedback: explanation,
      options: [{ whyWrong: "That measures one strip." }, { whyWrong: null }],
    },
    {
      id: "b2",
      answer: "Lay two equal strips end to end.",
      rubric: [{ statement: "Count both lengths." }],
      sourceIds: ["ruler#1", "scale#1", "scale#2"],
      review: [
        { cell: "ruler", kind: "chapter", media: "lesson.mp4#t=1.000,12.000" },
        { cell: "scale", kind: "chapter", media: "lesson.mp4#t=13.000,26.000" },
      ],
    },
    {
      id: "b3",
      answer: "14 cm",
      numberKey: { tolerance: 0.1, formula: "x * 2", variants: [{ key: 14 }, { key: 18 }] },
    },
    {
      id: "b4",
      solution: { js: "function double(x) { return 2*x; }" },
      checks: [{ expect: 24 }],
      timeLimitMs: 5000,
    },
  ]);
  const rows = deck.tsv
    .trim()
    .split("\n")
    .map((line) => line.split("\t"));
  expect(rows).toHaveLength(4);
  expect(rows.every((row) => row.length === 2)).toBe(true);
  expect(rows[0]?.[0]).toContain("A. Three inches");
  expect(rows[0]?.[1]).toContain("B. Six inches");
  expect(rows[2]?.[0]).toContain("cm");
  expect(rows[3]?.[0]).toContain("function double(x) {}");
  expect(rows[3]?.[0]).not.toContain("return 2*x");
});

it("appends the bank after existing recall and held-out questions", () => {
  const script = "Measure. What next? Double.";
  const part = {
    id: "ruler",
    start: 1,
    end: 12,
    practice: {
      cue: "What next?",
      answer: "Double.",
      feedback: explanation,
      sourceIds: ["ruler#1"],
      questionAt: 3,
      answerAt: 6,
    },
  };
  const exam = [
    {
      id: "t",
      question: "Find a pair.",
      answer: "Two.",
      objective: "count",
      passed: true,
      atoms: ["length"],
      support: [
        { cell: "ruler", quote: "Measure.", start: 0, end: 8, scriptSha256: sha256(script) },
      ],
    },
  ];
  const deck = makeDeck(
    { ...lesson, parts: [part] },
    exam,
    new Map([["ruler", { script, words: [] }]]),
    [choice],
  );
  expect(deck.questions.map((q) => q.id)).toEqual(["r1", "q1", "b1"]);
  expect(deck.answers.map((a) => a.id)).toEqual(["r1", "q1", "b1"]);
});

it("refuses a bank question if any tested atom or topic chapter is missing", () => {
  expect(() =>
    makeDeck({ ...lesson, facts: lesson.facts.slice(0, 2) }, [], new Map(), [written]),
  ).toThrow(/multiply/);
  expect(() =>
    makeDeck({ ...lesson, parts: lesson.parts.slice(0, 1) }, [], new Map(), [written]),
  ).toThrow(/scale/);
  const recap = { ...lesson, parts: lesson.parts.map((p) => ({ ...p, kind: "recap" as const })) };
  expect(() => makeDeck(recap, [], new Map(), [choice])).toThrow(/ruler/);
  const unbound = { ...lesson, facts: [{ id: "ruler", atom: "length" }] };
  expect(() => makeDeck(unbound, [], new Map(), [choice])).toThrow(/invalid topic source/);
});

it("strips grading data from stored quiz prompts and returns it only for the requested solution", async ({
  onTestFinished,
}) => {
  const dir = mkdtempSync(join(tmpdir(), "bank-cards-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const query = (...flags: string[]) => inspectProduction(["--inspect", dir, ...flags], dir);
  writeJsonAtomic(join(dir, "run.json"), {
    format: "production-run-v1",
    directory: "runs/run-local",
    mode: "replay",
    status: "ready",
    stage: "video",
  });
  writeJsonAtomic(join(dir, "lesson.sources.json"), {
    ...lesson,
    format: "lesson-index-v1",
    source: "researched",
    fps: 24,
    frames: 624,
    shots: [],
  });
  const deck = makeDeck(lesson, [], new Map(), [choice, written, number, code]);
  const recall = {
    id: "r1",
    type: "retrieval",
    question: "Which name?",
    stimulus: { part: 1, from: 1, to: 2, media: "lesson.mp4#t=1.000,2.000" },
  };
  writeJsonAtomic(join(dir, "lesson.questions.json"), [
    { ...recall, stimulus: { ...recall.stimulus, media: "secret", cell: "secret" } },
    ...deck.questions.map((item, i) => ({
      ...item,
      ...deck.answers[i],
      starter: {
        ...(item.type === "code" ? item.starter : {}),
        checks: ["secret"],
        solution: "secret",
      },
    })),
  ]);
  expect(await query("--quiz")).toHaveProperty("questions", [recall, ...deck.questions]);
  writeJsonAtomic(join(dir, "lesson.solutions.json"), deck.answers);
  expect(await query("--question", "b1")).toMatchObject({
    item: deck.questions[0],
    solution: { key: "B", options: [{ whyWrong: "That measures one strip." }, { whyWrong: null }] },
    facts: [lesson.facts[0]],
  });
  expect(await query("--atom", "multiply")).toMatchObject({ questions: ["b2"] });
});
