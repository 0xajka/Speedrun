import { expect, it } from "vitest";
import { fakeLlm } from "../llm/fake-llm.ts";
import { InvalidModelReply } from "../llm/reply.ts";
import { withStableBoundaries } from "../prompts/untrusted.ts";
import { reviewClarity } from "./clarity.ts";

const opening = {
  paragraph: 1,
  pass: true,
  evidence: "Distance counts the whole path you travel.",
  reason: "I count every part of my path.",
};
const application = {
  paragraph: 2,
  pass: true,
  evidence: "Walk two steps out and two back. Both legs count, so the distance is four steps.",
  reason: "I add both legs because the return trip still counts.",
};
const example = "Walking out and back covers four steps because each leg adds two.";
const topic = {
  model: "judge",
  kind: "topic",
  script: `${opening.evidence}\n\n${application.evidence}`,
} as const;

const close = {
  paragraph: 3,
  evidence: "Distance includes the trip back. Displacement depends on where the trip ends.",
  pass: true,
  reason: "The starting and ending points determine displacement.",
};
const transfer = {
  change: "Walk three steps back instead of two.",
  prediction: "The whole path now measures five steps because the three steps back count too.",
  basis: "Distance includes the trip back.",
};
const heard = {
  ...topic,
  script: `${topic.script}\n\n${close.evidence}`,
  modeling: "declarative" as const,
};
const checks = [opening, application, close];

it("tests the closing rule on a changed case during the same blind listen", async () => {
  const fake = fakeLlm(() => JSON.stringify({ example, checks, transfer }));
  const gate = await reviewClarity(fake.llm, heard);
  expect(fake.requests).toHaveLength(1);
  expect(fake.requests[0]?.user).not.toContain(transfer.change);
  expect(gate.pass).toBe(true);
  expect(gate.evidence.join(" ")).toContain(transfer.prediction);
  expect(gate.evidence.join(" ")).toContain(transfer.basis);
});

it("sends a missing decision rule back to the writer even if the retelling passed", async () => {
  const fake = fakeLlm(() => JSON.stringify({ example, checks, transfer: null }));
  const gate = await reviewClarity(fake.llm, heard);
  expect(gate.pass).toBe(false);
  expect(gate.detail).toContain("changed case");
});

it.each([
  { ...transfer, basis: "Distance is the final position." },
  { ...transfer, basis: opening.evidence },
  { ...transfer, change: application.evidence },
  { ...transfer, prediction: transfer.change },
  { ...transfer, prediction: transfer.basis },
])("rejects fabricated support and copied demonstrations for transfer %#", async (invalid) => {
  const fake = fakeLlm(() => JSON.stringify({ example, checks, transfer: invalid }));
  await expect(reviewClarity(fake.llm, heard)).rejects.toBeInstanceOf(InvalidModelReply);
});

it("asks for a first hearing of only the spoken script and records the listener's retelling", async () => {
  const fake = fakeLlm(() => JSON.stringify({ example, checks: [opening, application] }));
  const gate = await reviewClarity(fake.llm, topic);
  expect(gate).toMatchObject({ gate: "clarity", pass: true });
  expect(gate.evidence.join(" ")).toContain(example);
  expect(gate.evidence.join(" ")).toContain(application.evidence);
  const request = fake.requests[0];
  expect(request).toMatchObject({
    agent: "scriptJudge",
    label: "clarity review",
    model: "judge",
    system: expect.stringContaining("novice"),
  });
  const prompt = withStableBoundaries(request?.user ?? "");
  expect(prompt).toMatch(/^SCRIPT\n/);
  expect(prompt).toContain(`<untrusted-1>\n${topic.script}\n</untrusted-1>`);
});

it("accepts an intro without a worked example", async () => {
  const fake = fakeLlm(() => JSON.stringify({ example: null, checks: [opening] }));
  const gate = await reviewClarity(fake.llm, {
    model: "judge",
    kind: "lesson",
    script: opening.evidence,
  });
  expect(gate.pass).toBe(true);
  expect(fake.requests[0]?.system).toContain("intro");
});

it.each([
  {
    evidence: "She walks back, so add both legs.",
    reason: "Name the walker before using she and state where she started.",
  },
  {
    evidence: "The scoreboard goes dark. The distance is four.",
    reason: "The dark scoreboard gives no path or unit. Explain what moved and how far.",
  },
])(
  "blocks the gap in $evidence and tells the editor where to fix it",
  async ({ evidence, reason }) => {
    const checks = [opening, { paragraph: 2, pass: false, evidence, reason }];
    const fake = fakeLlm(() => JSON.stringify({ example: null, checks }));
    const gate = await reviewClarity(fake.llm, {
      ...topic,
      script: `${opening.evidence}\n\n${evidence}`,
    });
    expect(gate).toMatchObject({ gate: "clarity", pass: false });
    expect(gate.detail).toContain("Paragraph 2");
    expect(gate.detail).toContain(reason);
    expect(gate.evidence.join(" ")).toContain(evidence);
  },
);

it.each([
  { example: null, checks: [opening, application] },
  { example: "null", checks: [opening, application] },
  { example: "Yes", checks: [opening, application] },
  { example: " ", checks: [opening, application] },
  { example, checks: [opening] },
  { example, checks: [opening, opening] },
  { example, checks: [application, opening] },
  { example, checks: [opening, { ...application, evidence: opening.evidence }] },
  { example, checks: [opening, { ...application, evidence: "two back" }] },
  { example, checks: [opening, { ...application, evidence: "A different walk.", pass: false }] },
  { example, checks: [opening, { ...application, pass: false, reason: " " }] },
  { example, checks: [opening, { ...application, pass: false, reason: "Unclear" }] },
  { example, checks: [opening, { ...application, pass: "true" }] },
  { example, checks: [opening, application], pass: true },
])("refuses incomplete or ungrounded clarity reviews %#", async (report) => {
  const fake = fakeLlm(() => JSON.stringify(report));
  await expect(reviewClarity(fake.llm, topic)).rejects.toBeInstanceOf(InvalidModelReply);
  expect(fake.requests).toHaveLength(2);
});
