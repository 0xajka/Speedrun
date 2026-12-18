import { expect, it } from "vitest";
import { lessonOf, topicOf } from "../course/cells.ts";
import { renderFamilyMap } from "../course/family-map.ts";
import { parseDraft } from "../gates/parse-draft.ts";
import { runDeterministicGates } from "../gates/run-gates.ts";
import { demonstrationGate } from "../judges/demonstration.ts";
import { reviewInstruction } from "../judges/instruction-review.ts";
import { fakeLlm, queuedLlm } from "../llm/fake-llm.ts";
import { InvalidModelReply } from "../llm/reply.ts";
import { fixtureCourse } from "../run/fixture-course.ts";
import { allocationFor } from "./instruction-plan.ts";
import { applyDesign, designBrief, designScript } from "./script-design.ts";
import { buildTopicPrompt } from "./topic-prompt.ts";
import { checkExample, chooseExample } from "./worked-example.ts";

const assignment = {
  term: "Working memory",
  primary: "hold",
  example: null,
  facts: [
    { id: "hold", statement: "Working memory keeps information in mind while you use it." },
    { id: "repeat", statement: "Short-term memory briefly holds information." },
  ],
  objective: "Distinguish repeating a pair from comparing its members.",
};
const illustration = {
  kind: "illustration" as const,
  sourceIds: ["hold"],
  label: "Two spoken numbers",
  setup: "You hear nine and four. The voice stops.",
  task: "Say the smaller number first.",
  action: "Keep nine and four in mind and compare them.",
  result: "Four comes before nine.",
  why: "The comparison needs both numbers after the voice stops.",
  distinction: "Repeating the numbers keeps their original order. Comparing changes the order.",
};
const pass = { pass: true, reason: "The operation uses both numbers after the voice stops." };
const accepted = { support: pass, reasoning: pass, clarity: pass, distinction: pass };
const rejection = {
  ...accepted,
  clarity: { pass: false, reason: "State the goal before giving the answer." },
};

it("separates the example writer and reviewer and revises before planning", async () => {
  const first = { ...illustration, task: "Give the answer." };
  const run = queuedLlm([first, rejection, illustration, accepted].map((x) => JSON.stringify(x)));
  const result = await chooseExample(run.llm, "author", "reader", assignment, ["Earlier lesson"]);
  expect(result).toEqual({ ...illustration, review: accepted });
  expect(run.requests.map((r) => [r.label, r.model])).toEqual([
    ["choose worked example", "author"],
    ["review worked example", "reader"],
    ["choose worked example", "author"],
    ["review worked example", "reader"],
  ]);
  expect(run.requests[0]?.user).toContain("Earlier lesson");
  expect(run.requests[1]?.user).not.toContain("Earlier lesson");
  expect(run.requests[2]?.user).toContain(rejection.clarity.reason);
  expect(run.requests[2]?.user).toContain(first.task);
  expect(run.requests[3]?.user).not.toContain(first.task);
});

it("withholds a twice-rejected demonstration", async () => {
  const run = queuedLlm(
    [illustration, rejection, illustration, rejection].map((x) => JSON.stringify(x)),
  );
  await expect(chooseExample(run.llm, "author", "reader", assignment, [])).rejects.toThrow(
    "State the goal",
  );
  expect(run.requests).toHaveLength(4);
});

it.each([
  { sourceIds: ["hold", "invented"] },
  { sourceIds: ["hold", "hold"] },
  { sourceIds: ["repeat"] },
  { task: "" },
  { kind: "assigned" as const },
  { review: rejection },
])("rejects an invalid stored example %o", (change) => {
  expect(() =>
    checkExample(assignment, { ...illustration, review: accepted, ...change }),
  ).toThrow();
});

it("does not replace an assigned case with a different illustration", () => {
  const given = { ...assignment, example: "repeat" };
  const proposed = { ...illustration, review: accepted };
  expect(() => checkExample(given, proposed)).toThrow();
  expect(() => checkExample(given, { ...proposed, kind: "assigned" })).toThrow();
  expect(() =>
    checkExample(given, { ...proposed, kind: "assigned", sourceIds: ["hold", "repeat"] }),
  ).not.toThrow();
});

const cell = { kind: "topic", id: "T-1.A::alpha" } as const;
const definition = "Working memory keeps information in mind while you use it.";
const model =
  "A voice says nine, four. To put the smaller number first, compare both numbers. Four is smaller, so say four, nine.";
const boundary = "Working memory lets you use a detail even after the sound has stopped.";
const script = [definition, model, boundary].join("\n\n");

async function worked() {
  const course = fixtureCourse();
  const topic = topicOf(course, cell.id);
  topic.term = assignment.term;
  topic.definition = definition;
  topic.atoms = [definition];
  topic.example = null;
  topic.closing = { mode: "bound", scopeLimit: definition };
  const brief = designBrief(course, cell, { mode: "worked" });
  const { primary, example } = brief;
  const selection = {
    primary,
    example,
    support: [],
    objective: assignment.objective,
    meaning: definition,
    rationale: "Comparing numbers uses the information.",
  };
  const proposal = { ...illustration, sourceIds: [primary] };
  const steps = [definition, model, boundary].map((explain, i) => ({
    paragraph: i + 1,
    purpose: "Teach the use of a remembered detail.",
    explain,
    sourceIds: [primary],
  }));
  const run = queuedLlm([selection, proposal, accepted, { steps }].map((x) => JSON.stringify(x)));
  const design = await designScript(run.llm, "writer", brief, [], "judge");
  return { course, design, plan: applyDesign(course, cell, design), run, primary };
}

it("allocates one approved illustration without treating its givens as course facts", async () => {
  const { course, design, plan, run, primary } = await worked();
  expect(run.requests.map((r) => r.label)).toEqual([
    "select teaching facts",
    "choose worked example",
    "review worked example",
    "plan teaching moves",
  ]);
  expect(run.requests[3]?.user).toContain(illustration.task);
  expect(run.requests[3]?.user).not.toContain(pass.reason);
  expect(plan.example).toBeNull();
  expect(plan.objectives).toEqual([{ id: primary, statement: definition }]);
  expect(plan.steps[1]?.move).toBe("workExample");
  const before = renderFamilyMap(course, "T-1.A", true);
  const prompt = buildTopicPrompt(course, cell.id, "short-video", plan);
  expect(prompt).toContain(illustration.label);
  expect(prompt).not.toContain("alpha: none");
  expect(prompt).not.toContain("No assigned case.");
  expect(prompt).not.toContain(pass.reason);
  expect(renderFamilyMap(course, "T-1.A", true)).toBe(before);
  expect(before).not.toContain(illustration.label);
  expect(topicOf(course, cell.id).example).toBeNull();
  expect(() => applyDesign(course, cell, { ...design, demonstration: null })).toThrow(
    /worked example/,
  );
  lessonOf(course, "T-1.A").bannedLabels = ["spoken numbers"];
  expect(() => applyDesign(course, cell, design)).toThrow(/reserved/);
});

it("allows only the approved hypothetical quantities in an illustration", async () => {
  const { plan } = await worked();
  expect(demonstrationGate(plan, script).pass).toBe(true);
  expect(demonstrationGate(plan, script.replace("nine", "9")).pass).toBe(true);
  expect(demonstrationGate(plan, script.replace("nine", "six")).pass).toBe(false);
  const demo = plan.design?.demonstration;
  if (!demo) throw new Error("missing example");
  demo.kind = "application";
  expect(demonstrationGate(plan, script).pass).toBe(false);
});

it("does not require a named entity marker for an unnamed illustration", async () => {
  const { course, plan } = await worked();
  const allocation = allocationFor(cell.id, plan);
  expect(allocation?.label).toBe(illustration.label);
  const gates = (examples: string[]) =>
    runDeterministicGates({
      course,
      cell,
      allocation,
      draft: parseDraft(`${script}\n<!-- lea-cases ${JSON.stringify({ examples })} -->`),
    }).find((g) => g.gate === "exampleCount");
  expect(gates([])?.pass).toBe(true);
  expect(gates(["A train", "A scoreboard"])?.pass).toBe(false);
});

it("withholds a script that mentions every fact but skips the reasoning", async () => {
  const { plan, primary } = await worked();
  const result = {
    checks: [{ ...pass, id: primary, evidence: definition }],
    demonstration: {
      pass: false,
      evidence: model,
      reason: "Explain why both numbers must be kept in mind.",
    },
    distinction: { ...pass, evidence: boundary },
  };
  const judge = fakeLlm(() => JSON.stringify(result));
  const verdict = await reviewInstruction(judge.llm, "listener", "instruction", plan, script);
  expect(verdict).toMatchObject({
    pass: false,
    detail: expect.stringContaining(result.demonstration.reason),
  });
  expect(judge.requests[0]?.user).not.toContain(pass.reason);
  expect(judge.requests[0]?.user).toContain(illustration.why);
  expect(verdict.evidence).toHaveLength(3);
});

it.each([null, definition, boundary, "nine, four", undefined])(
  "requires the full worked paragraph even when every objective passes %#",
  async (evidence) => {
    const { plan, primary } = await worked();
    const judge = fakeLlm(() =>
      JSON.stringify({
        checks: [{ ...pass, id: primary, evidence: definition }],
        demonstration: evidence === undefined ? undefined : { ...pass, evidence },
        distinction: { ...pass, evidence: boundary },
      }),
    );
    await expect(
      reviewInstruction(judge.llm, "listener", "instruction", plan, script),
    ).rejects.toBeInstanceOf(InvalidModelReply);
  },
);
