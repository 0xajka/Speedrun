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
