import { expect, it } from "vitest";
import { fakeLlm } from "../llm/fake-llm.ts";
import { InvalidModelReply } from "../llm/reply.ts";
import type { InstructionPlan } from "../prompts/instruction-plan.ts";
import { withStableBoundaries } from "../prompts/untrusted.ts";
import { reviewInstruction } from "./instruction-review.ts";

const plan: InstructionPlan = {
  term: "Distance",
  curriculumExcerpt: "1.2",
  objectives: [
    { id: "a", statement: "Add both legs." },
    { id: "b", statement: "Compare with displacement." },
  ],
  steps: [{ paragraph: 1, move: "model", objectiveIds: ["a"], statements: ["Add both legs."] }],
  example: { label: "Round trip", why: "Return to the starting point." },
  prior: [],
  related: ["Displacement"],
  guidance: [],
};
const script = "Walk two meters out and two back. Four meters traveled, zero displacement.";
const a = {
  id: "a",
  pass: true,
  evidence: "two meters out and two back",
  reason: "Counts both legs.",
};
const b = { id: "b", pass: true, evidence: "zero displacement", reason: "Contrasts results." };

it.each(["coverage", "instruction", "relevance", "depth"] as const)(
  "reviews %s against every objective with fenced lesson inputs",
  async (stage) => {
    const fake = fakeLlm(() => JSON.stringify({ checks: [b, a] }));
    const result = await reviewInstruction(fake.llm, "judge", stage, plan, script);
    expect(result).toMatchObject({ gate: stage, pass: true });
    expect(result.evidence.join(" ")).toContain(a.evidence);
    const request = fake.requests[0];
    expect(request).toMatchObject({
      agent: "scriptJudge",
      model: "judge",
      label: `instruction review (${stage})`,
    });
    const prompt = withStableBoundaries(request?.user ?? "");
    expect(prompt).toContain(`<untrusted-1>\n${JSON.stringify(plan)}\n</untrusted-1>`);
    expect(prompt).toContain(`<untrusted-2>\n${script}\n</untrusted-2>`);
  },
);

it("flags a label that appears without its supporting reasoning", async () => {
  const reason = "Explain why returning to the starting point makes displacement zero.";
  const fake = fakeLlm(() =>
    JSON.stringify({ checks: [a, { ...b, pass: false, evidence: null, reason }] }),
  );
  expect(await reviewInstruction(fake.llm, "judge", "depth", plan, script)).toMatchObject({
    pass: false,
    detail: expect.stringContaining(reason),
  });
});

it.each(
  [
    [a],
    [a, a],
    [a, { ...b, id: "c" }],
    [a, { ...b, evidence: null }],
    [a, { ...b, evidence: " " }],
    [a, { ...b, evidence: "An invented quote" }],
    [a, { ...b, pass: false, evidence: "An invented defect" }],
    [a, { ...b, reason: "" }],
    [a, { ...b, pass: "true" }],
    [a, { ...b, extra: 1 }],
  ].map((checks) => ({ checks })),
)("rejects malformed or ungrounded verdicts %#", async ({ checks }) => {
  const fake = fakeLlm(() => JSON.stringify({ checks }));
  await expect(
    reviewInstruction(fake.llm, "judge", "instruction", plan, script),
  ).rejects.toBeInstanceOf(InvalidModelReply);
  expect(fake.requests).toHaveLength(2);
});

it("refuses an empty or ambiguous objective list before requesting review", async () => {
  const fake = fakeLlm(() => "{}");
  for (const objectives of [[], [...plan.objectives, ...plan.objectives]]) {
    await expect(
      reviewInstruction(fake.llm, "judge", "coverage", { ...plan, objectives }, script),
    ).rejects.toThrow(/objective IDs/);
  }
  expect(fake.requests).toEqual([]);
});

const designed: InstructionPlan = {
  ...plan,
  steps: [
    ...plan.steps,
    {
      paragraph: 2,
      move: "compare",
      objectiveIds: ["b"],
      statements: ["Compare with displacement."],
      misconception: "A return trip has no distance.",
    },
  ],
  design: {
    bigIdea: null,
    learnerCan: "Distinguish distance from displacement.",
    selection: {
      primary: "a",
      support: ["b"],
      example: null,
      objective: "Work a round trip.",
      meaning: "A planner's gloss.",
      rationale: "A planner's hunch.",
    },
    steps: [
      { paragraph: 1, sourceIds: ["a"], purpose: "Add", explain: "A planner's calculation." },
      { paragraph: 2, sourceIds: ["b"], purpose: "Contrast", explain: "A planner's inference." },
    ],
  },
};
const first = { ...a, evidence: "Walk two meters out and two back. The distance is four meters." };
const second = { ...b, evidence: "You end where you started, so displacement is zero." };
const designedScript = `${first.evidence}\n\n${second.evidence}`;

const applicationPlan = { ...designed, applicationIds: ["a"] };
const application = {
  id: "a",
  rule: first.evidence,
  change: "Each leg is three meters",
  prediction: "The two lengths add to six meters.",
};

it("checks a changed case from spoken evidence in the depth review", async () => {
  const fake = fakeLlm(() =>
    JSON.stringify({ checks: [first, second], applications: [application] }),
  );
  const result = await reviewInstruction(
    fake.llm,
    "judge",
    "depth",
    applicationPlan,
    designedScript,
  );
  expect(result.pass).toBe(true);
  expect(result.evidence.join(" ")).toContain(application.prediction);
  expect(fake.requests[0]?.user).toContain('"applicationIds":["a"]');
  expect(fake.requests).toHaveLength(1);
});

it("sends an example without an applicable rule back for a depth repair", async () => {
  const fake = fakeLlm(() =>
    JSON.stringify({ checks: [first, second], applications: [{ ...application, rule: null }] }),
  );
  const result = await reviewInstruction(
    fake.llm,
    "judge",
    "depth",
    applicationPlan,
    designedScript,
  );
  expect(result.pass).toBe(false);
  expect(result.detail).toContain("application a");
});

it.each([
  { rows: [] },
  { rows: [{ ...application, change: application.prediction }] },
  { rows: [{ ...application, prediction: first.evidence }] },
  { rows: [{ ...application, rule: "Walk" }] },
  { rows: [application, application] },
  { rows: [{ ...application, id: "b" }] },
  { rows: [{ ...application, rule: "The story makes the answer obvious." }] },
])("rejects missing, duplicate or unsupported applications %#", async ({ rows }) => {
  const fake = fakeLlm(() => JSON.stringify({ checks: [first, second], applications: rows }));
  await expect(
    reviewInstruction(fake.llm, "judge", "depth", applicationPlan, designedScript),
  ).rejects.toBeInstanceOf(InvalidModelReply);
});

it.each(["coverage", "instruction", "relevance", "depth"] as const)(
  "grounds %s in full assigned paragraphs and withholds the planner's answers",
  async (stage) => {
    const fake = fakeLlm(() => JSON.stringify({ checks: [second, first] }));
    const result = await reviewInstruction(fake.llm, "judge", stage, designed, designedScript);
    expect(result.pass).toBe(true);
    const request = fake.requests[0];
    const prompt = withStableBoundaries(request?.user ?? "");
    expect(prompt).toContain(JSON.stringify(plan.objectives));
    expect(prompt).toContain(JSON.stringify(plan.example));
    expect(prompt).toContain('"curriculumExcerpt":"1.2"');
    expect(prompt).toContain("A return trip has no distance.");
    expect(prompt).toContain("Distinguish distance from displacement.");
    expect(prompt).toContain("Contrast");
    expect(prompt).not.toContain("A planner's");
    expect(prompt).toContain(`<untrusted-2>\n${designedScript}\n</untrusted-2>`);
  },
);

it.each([
  { ...first, evidence: "two" },
  { ...first, evidence: "Walk two meters out and two back." },
  { ...first, evidence: second.evidence },
  { ...first, evidence: designedScript },
  { ...first, evidence: "A planner's calculation." },
  { ...first, pass: false, evidence: "meters" },
])("rejects partial, misplaced or invented design evidence %#", async (check) => {
  const fake = fakeLlm(() => JSON.stringify({ checks: [check, second] }));
  await expect(
    reviewInstruction(fake.llm, "judge", "instruction", designed, designedScript),
  ).rejects.toBeInstanceOf(InvalidModelReply);
});

it("allows an explicit failure for missing material and for a defect outside its assigned paragraph", async () => {
  const checks = [
    { ...first, pass: false, evidence: null, reason: "Show how the two legs add to four." },
    { ...second, pass: false, evidence: first.evidence, reason: "Move this comparison later." },
  ];
  const fake = fakeLlm(() => JSON.stringify({ checks }));
  const result = await reviewInstruction(fake.llm, "judge", "coverage", designed, designedScript);
  expect(result).toMatchObject({ gate: "coverage", pass: false });
  for (const check of checks) expect(result.detail).toContain(check.reason);
});
