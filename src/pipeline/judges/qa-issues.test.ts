import { describe, expect, it } from "vitest";
import { fakeLlm } from "../llm/fake-llm.ts";
import { InvalidModelReply } from "../llm/reply.ts";
import { runAccuracyJudge } from "./accuracy.ts";

const input = {
  script: "An ion has charge.",
  sourceContent: null,
  workedExample: null,
  model: "openai/gpt-6.2-astra",
  writer: "anthropic" as const,
};
describe("accuracy reply schema", () => {
  it.each([
    undefined,
    null,
    "[ ]",
    {},
    [null],
    [{ category: "unverified-assertion", explanation: "x", impact: "severe" }],
  ])("withholds a stamp for malformed concerns %j", async (concerns) => {
    const fake = fakeLlm(() => JSON.stringify({ pass: true, concerns, rationale: "ok" }));
    await expect(runAccuracyJudge(fake.llm, input)).rejects.toBeInstanceOf(InvalidModelReply);
    expect(fake.requests).toHaveLength(2);
  });
  it.each([
    { concerns: [], rationale: "ok" },
    { pass: true, concerns: [] },
    { pass: "yes", concerns: [], rationale: "ok" },
    { pass: false, concerns: [], rationale: "no" },
  ])("rejects incomplete and contradictory submissions %j", async (reply) => {
    await expect(
      runAccuracyJudge(fakeLlm(() => JSON.stringify(reply)).llm, input),
    ).rejects.toBeInstanceOf(InvalidModelReply);
  });
});
