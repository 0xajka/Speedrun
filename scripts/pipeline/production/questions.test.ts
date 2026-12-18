import { expect, it } from "vitest";
import { kept } from "../../../src/pipeline/organize/types.ts";
import { withStableBoundaries } from "../../../src/pipeline/prompts/untrusted.ts";
import type { BankedQuestion, TopicBank } from "../../../src/pipeline/questions/bank.ts";
import { briefBlock } from "../../../src/pipeline/questions/write.ts";
import { publishableQuestions, questionTopics } from "./questions.ts";

const statement = "A week has seven days.";
const atom = { id: "week", kind: "fact", statement } as const;
const verified = { atom: atom.id, statement };
const claim = {
  ...atom,
  origin: "calendar",
  status: "kept",
  notation: null,
  madeBy: "anthropic",
  checkedBy: "openai",
  quote: statement,
  embedding: [1, 0],
  passageId: "p1",
  sourceDate: null,
  conflictQuote: null,
  conflictPassageId: null,
} as const;
const topic = kept({
  id: "calendar",
  name: "Calendar",
  learnerCan: "Count days.",
  type: "concept",
  otherNames: [],
  sourceRank: 0,
  atoms: [{ ...atom, notation: false }],
});
const course = {
  organized: { topics: [topic], needs: [], order: [topic.id], units: [], log: [] },
  index: new Map([[atom.id, claim]]),
};
it("restores the checked atom and its embedding in teaching order", () => {
  expect(questionTopics(course, [verified])).toMatchObject([
    { id: "calendar", atoms: [{ ...atom, embedding: [1, 0] }] },
  ]);
  expect(() => questionTopics(course, [{ ...verified, statement: "Eight days." }])).toThrow(
    /changed/,
  );
  expect(() => questionTopics(course, [verified, verified])).toThrow(/duplicate/);
  expect(() => questionTopics(course, [verified, { atom: "other", statement }])).toThrow(/missing/);
  expect(() => questionTopics({ ...course, index: new Map() }, [verified])).toThrow(/missing/);
});

it("keeps a screened example separate from the course and from the evidence", () => {
  const brief = { goal: "Read a calendar.", audience: null, depth: "working" };
  const plain = briefBlock(brief).text;
  const spoken = briefBlock({ ...brief, narration: "Count each day." }).text;
  expect(withStableBoundaries(spoken).startsWith(withStableBoundaries(plain))).toBe(true);
  expect(spoken).toContain("Count each day.");
  expect(spoken).toContain("Use only the checked atoms");
  expect(plain).not.toContain("narration");
});

function bank(id: string, stem: string, giveawayRisk = false): TopicBank {
  const plan = {
    id,
    type: "written",
    form: null,
    atomIds: [id],
    sources: [],
    contrast: null,
    disputed: false,
  } as const;
  const question: BankedQuestion = {
    draft: {
      plan,
      type: "written",
      stem,
      explanation: statement,
      modelAnswer: "Seven.",
      rubric: [{ atomId: id, statement }],
    },
    madeBy: "anthropic",
    checkedBy: "stand-in",
    writtenBy: "writer",
    giveawayRisk,
  };
  return {
    plan: { items: [plan], singleForm: [] },
    questions: [question],
    dropped: [],
    unquestioned: [],
    giveawayRisk: Number(giveawayRisk),
    singleForm: [],
    noPractice: false,
  };
}
it("recomputes coverage after removing giveaways, reserved questions and cross-topic copies", () => {
  const first = bank("one", "How many days?");
  const result = publishableQuestions(
    [
      first,
      bank("two", "HOW, many days..."),
      bank("three", "Can you say how long is a week?"),
      bank("four", "A week is seven days, right?", true),
    ],
    ["How long is a week?"],
  );
  expect(result.accepted).toEqual(first.questions);
  expect(result.omitted.map((o) => o.itemId)).toEqual(["two", "three", "four"]);
  expect(result.missing).toEqual(["two", "three", "four"]);
});

it.each([
  ["What is 6 - 2?", "What is 6 / 2?"],
  ["Is -5 less than zero?", "Is 5 less than zero?"],
  ["What is 2²?", "What is 22?"],
  ["What is 2?", "What is 2²?"],
  ["- 5 + 1?", "5 + 1?"],
  ["- x + 1?", "x + 1?"],
  ["- .5 + 1?", ".5 + 1?"],
  ["What is 1.5?", "What is 1/5?"],
  ["What is (2 + 3) * 4?", "What is 2 + 3 * 4?"],
  ["Calculate 2/π.", "Calculate 2π."],
  ["Calculate 6 − π.", "Calculate 6π."],
  ["Calculate π-2.", "Calculate π2."],
  ["Calculate 2/sqrt(9).", "Calculate 2sqrt(9)."],
  ["Calculate 3/abc.", "Calculate 3abc."],
  ["- π + 1?", "π + 1?"],
  ["- (2 + 3)?", "(2 + 3)?"],
])("keeps distinct questions %s and %s in practice and across the holdout", (left, right) => {
  const first = bank("one", left);
  const second = bank("two", right);
  expect(publishableQuestions([first, second], []).accepted).toEqual([
    ...first.questions,
    ...second.questions,
  ]);
  expect(publishableQuestions([second], [left]).accepted).toEqual(second.questions);
  expect(publishableQuestions([first], [right]).accepted).toEqual(first.questions);
});

it.each([
  ["What is 6 − 2?", "WHAT is 6-2!"],
  ["What is 2²?", "What is 2 ^ 2?"],
  ["What is ½?", "What is 1 / 2?"],
  ["Calculate 2/π.", "Calculate 2 ÷ pi!"],
  ["Calculate π−2.", "Calculate pi - 2."],
  ["What is (2 + 3) × 4?", "What is (2+3)*4?"],
  ["How many days?", "ＨＯＷ,  many-days!"],
  ["What is COVID-19?", "What is COVID 19?"],
])("omits reformatted copies of %s, including embedded lesson questions", (stem, copy) => {
  const first = bank("one", stem);
  const second = bank("two", copy);
  expect(publishableQuestions([first, second], []).omitted).toMatchObject([
    { itemId: "two", reason: "duplicate question" },
  ]);
  const embedded = bank("three", `Try this: ${copy} Explain your answer.`);
  expect(publishableQuestions([embedded], [stem]).omitted).toMatchObject([
    { itemId: "three", reason: "repeats a lesson question" },
  ]);
});

it.each([
  ["A week has how many days?", "- "],
  ["6 - 2?", "1) "],
  ["6 - 2?", "* "],
  ["6 - 2?", "- "],
  ["6 - 2?", "A) "],
  ["6 - 2?", "(b) "],
])("recognizes a hidden question %s after a list marker %s", (stem, marker) => {
  const copy = bank("copy", `Try this:\n${marker}${stem}`);
  expect(publishableQuestions([copy], [stem]).omitted).toMatchObject([
    { itemId: "copy", reason: "repeats a lesson question" },
  ]);
});

it.each([
  ["A week has how many days?", "- A week has how many days?"],
  ["A week has how many days?", "A) A week has how many days?"],
  ["A week has how many days?", "Read this: (A week has how many days?)"],
  [
    "A week ends.\nWhat comes next? Explain.",
    "Read this: (A week ends.\nWhat comes next? Explain.)",
  ],
  ["6 - 2?", "Ask yourself (6 − 2?)"],
  ["6 - 2?", "A) 6 - 2?"],
  ["6 - 2?", "Choose: A) 6 - 2?"],
  ["(2 + 3) × 4?", "Try this: ((2 + 3) * 4?)"],
  ["(2 + 3) × 4?", "What is (2 + 3) * 4?"],
  ["2/π?", "(b) 2 ÷ pi?"],
])("keeps the hidden question %s out of %s", (hidden, text) => {
  const result = publishableQuestions([bank("copy", text)], [hidden]);
  expect(result.accepted).toEqual([]);
  expect(result.omitted).toMatchObject([{ itemId: "copy", reason: "repeats a lesson question" }]);
});
