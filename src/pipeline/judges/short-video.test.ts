import { expect, it } from "vitest";
import { topicOf } from "../course/cells.ts";
import { miniCourse } from "../course/fixtures/mini-course.ts";
import type { Cell } from "../course/types.ts";
import { parseDraft } from "../gates/parse-draft.ts";
import { requestKey } from "../model/request-key.ts";
import { judgeContextFor } from "../wire/judge-context.ts";
import { fakeJudges } from "./judge-replies.ts";
import { createPaidGates } from "./paid-judges.ts";

const referenceKeys: { cell: Cell; keys: Record<string, string> }[] = [
  {
    cell: {
      kind: "topic",
      id: "MINI-rhythm::beat-counter",
    },
    keys: {
      "verify narrated claims": "79dde3e5e06ad1a2cdc16feb385fe988d31aa1f9d27299cf35daf2469a4f6ac8",
      "check case alignment": "67515f651b4959bedfbdf8fa0a984e79ff7d9f47cee5cae849b01f452c465a75",
      "weigh interacting ideas": "121da2617f0c151a5f41542ed8b9275004b336b5abd1a7855213c01aed5f1723",
      "check teaching moves (topic)":
        "fff152ea8a2e2a7f162bfbd864dd07917b75a2758156d48469947767d449f42f",
    },
  },
  {
    cell: {
      kind: "topic",
      id: "MINI-silence::rest-symbol",
    },
    keys: {
      "verify narrated claims": "03c3411f6b5f538a73569dad0c960efe31dd87bc03d88f76b9423d566ef3ce5c",
      "check case alignment": "827340481c2c26d441bcd3f0e55e9961132c719411d60409cc70b1781813226d",
      "weigh interacting ideas": "d26ddd416a2c2c109225f6c0bdfc5f9531d9b57270bcd2e53df040b77e7f759a",
      "check teaching moves (topic)":
        "c31b654b88cd7c9e7704705f4c96697747d1caa73a7a785565b4d837b8e8d0ea",
    },
  },
  {
    cell: {
      kind: "lesson",
      id: "MINI-rhythm",
    },
    keys: {
      "verify narrated claims": "690016100ad73fba4ddca0849e57e0bb276c895f29d2af2c05e06adc96e3a5d7",
      "check case alignment": "7cb2e0a513ae43aa8e5c2dff6890d1324215ccedbf99ad888f6d67d536db3367",
      "weigh interacting ideas": "cc0bdad58f7cf7ce07188d76b83e3afc7d899a934b4b80a207ffe0c76e796e38",
      "check teaching moves (lesson)":
        "931f0847833f44a77dbe40daede6cd7f4bff593c1bad62b6ca6142eb6ed691bf",
    },
  },
];

it.each(referenceKeys)("pins independent review requests for $cell.id", async ({ cell, keys }) => {
  const course = miniCourse();
  if (cell.kind === "topic") {
    const topic = topicOf(course, cell.id);
    topic.type = "principle";
    topic.kit = {
      beats: [{ beat: "extra", statements: ["Unrelated kit beat."] }],
      otherNames: [],
      sayAs: [],
      exhibits: [],
      imageKind: "none",
    };
  }
  const models = { others: "anthropic/claude-opus-4-8" };
  const context = judgeContextFor(course, cell, models, "short-video");
  const { llm, requests } = fakeJudges();
  const judges = createPaidGates(llm, context, () => [
    {
      gate: {
        gate: "upcomingTopics",
        pass: false,
        detail: "later term",
        evidence: ["rest symbol (x)"],
      },
      hits: ["rest symbol"],
      scope: "later-LESSON",
    },
  ]);
  const draft = parseDraft(
    'Numbers can show beats. A rest symbol marks a pause.\n<!-- lea-cases {"examples":["the bar count"]} -->',
  );
  const check = { writer: "anthropic", checkerModel: "openai/gpt-6.2-astra" } as const;
  const result = await judges(draft, check);
  expect(result.gates.filter((gate) => !gate.pass)).toMatchObject([
    { gate: "upcomingTopics", evidence: ["rest symbol: specialized"] },
  ]);
  expect(await judges(draft, check)).toEqual(result);
  expect(requests).toHaveLength(5);
  expect(Object.fromEntries(requests.map((req) => [req.label, requestKey(req)]))).toEqual({
    ...keys,
    "classify unfamiliar words": "c259620590fd3905c8c737f2f3e40f324b23804f623ef2ca15528aa44b5641af",
  });
});
