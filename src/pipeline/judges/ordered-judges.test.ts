import { expect, it } from "vitest";
import { miniCourse } from "../course/fixtures/mini-course.ts";
import { blockingFails } from "../gates/advisory.ts";
import { parseDraft } from "../gates/parse-draft.ts";
import { fakeLlm } from "../llm/fake-llm.ts";
import { MODEL_CHOICE } from "../models.ts";
import { instructionPlan } from "../prompts/instruction-plan.ts";
import { applyDesign, designBrief } from "../prompts/script-design.ts";
import { judgeContextFor } from "../wire/judge-context.ts";
import { passingReply } from "./judge-replies.ts";
import { orderedJudges } from "./ordered-judges.ts";

const course = miniCourse();
const cell = { kind: "topic", id: "MINI-rhythm::click-track" } as const;
const context = judgeContextFor(course, cell, { others: MODEL_CHOICE.scriptJudge.model });
const check = {
  writer: "anthropic",
  checkerModel: MODEL_CHOICE.scriptAccuracyJudge.model,
} as const;
const plan = instructionPlan(course, cell);
const { primary, example, learnerCan, bigIdea } = designBrief(course, cell);
const designed = applyDesign(course, cell, {
  learnerCan,
  bigIdea,
  selection: {
    primary,
    example,
    support: plan.objectives.map((o) => o.id).filter((id) => id !== primary && id !== example),
    objective: "Follow the tick.",
    meaning: "Each sound marks a beat.",
    rationale: "Use the loop.",
  },
  steps: plan.steps.map(({ paragraph, move, objectiveIds }) => ({
    paragraph,
    purpose: move,
    explain: "Explain the repeated tick.",
    sourceIds: objectiveIds,
  })),
});
const draft = parseDraft('She colors it.\n<!-- lea-cases {"examples":["marker detail"]} -->');
const input = { context, checks: () => [], future: () => [] };

function failExample(severity: string) {
  return fakeLlm((request) => {
    if (request.label === "check case alignment")
      return `{"concerns":[{"category":"wrong-relationship","explanation":"Unlicensed scene.","impact":"${severity}"}],"rationale":"Use the assigned example."}`;
    if (request.label.startsWith("instruction review"))
      return JSON.stringify({
        checks: plan.objectives.map(({ id }) => ({
          id,
          pass: true,
          evidence: "She",
          reason: "OK",
        })),
      });
    return passingReply(request);
  });
}

it.each(["medium", "high"])(
  "retains and blocks a %s example problem for a design",
  async (severity) => {
    const { llm, requests } = failExample(severity);
    const { gates } = await orderedJudges({ ...input, llm, plan: designed })(draft, check);
    expect(gates.slice(-2)).toMatchObject([
      { gate: "exampleFit", pass: false },
      { gate: "clarity", pass: false, detail: expect.stringContaining("Unlicensed scene.") },
    ]);
    expect(blockingFails(gates, "topic")).toMatchObject([{ gate: "clarity" }]);
    expect(requests.at(-1)?.label).toBe("check case alignment");
  },
);

it("keeps example advice and the previous requests unchanged without a design", async () => {
  const { llm, requests } = failExample("high");
  const { gates } = await orderedJudges({ ...input, llm, plan })(draft, check);
  expect(gates).toContainEqual(expect.objectContaining({ gate: "exampleFit", pass: false }));
  expect(blockingFails(gates, "topic")).toEqual([]);
  expect(requests.map((r) => r.label)).toEqual([
    "verify narrated claims",
    "weigh interacting ideas",
    "check case alignment",
    "check teaching moves (topic)",
    "instruction review (instruction)",
    "instruction review (relevance)",
    "instruction review (depth)",
  ]);
});

it("halts before instruction review when the unaided listener cannot follow the script", async () => {
  const reason = "Identify who is coloring which area and why.";
  const { llm, requests } = fakeLlm((request) => {
    if (request.label !== "clarity review") return passingReply(request);
    return JSON.stringify({
      example: null,
      checks: [{ paragraph: 1, pass: false, evidence: draft.script, reason }],
    });
  });
  const { gates } = await orderedJudges({ ...input, llm, plan: designed })(draft, check);
  expect(blockingFails(gates, "topic")).toMatchObject([
    { gate: "clarity", detail: expect.stringContaining(reason) },
  ]);
  const request = requests.at(-1);
  expect(request?.label).toBe("clarity review");
  expect(request?.user).toContain(draft.script);
  expect(`${request?.user} ${request?.system}`).not.toMatch(/recorded|click track|marker detail/i);
});
