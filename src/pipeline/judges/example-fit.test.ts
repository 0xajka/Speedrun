import { describe, expect, it } from "vitest";
import { queuedLlm } from "../llm/fake-llm.ts";
import { EXAMPLE_FIT_SKIPPED, exampleFitPrompt, runExampleFitJudge } from "./example-fit.ts";

const input = {
  script: "A war shows sovereignty.",
  examples: ["the invasion"],
  sourceContent: "- [anchor] recognition dispute",
  model: "claude-opus-4-8",
};

describe("runExampleFitJudge", () => {
  it("skips without calling the model when there is no source content", async () => {
    const { llm, requests } = queuedLlm([]);
    expect(await runExampleFitJudge(llm, { ...input, sourceContent: null })).toBe(
      EXAMPLE_FIT_SKIPPED,
    );
    expect(requests).toHaveLength(0);
  });

  it("wraps source, marker examples and script as outside text, or says none were declared", () => {
    const withExamples = exampleFitPrompt(input);
    const outside = withExamples.user.replace(
      /^<untrusted-([0-9a-f]{24})>\n[\s\S]*?\n<\/untrusted-\1>$/gm,
      "",
    );
    expect(withExamples.user).toMatch(
      /<untrusted-[0-9a-f]{24}>\n- the invasion\n<\/untrusted-[0-9a-f]{24}>/,
    );
    expect(withExamples.user).toMatch(
      /<untrusted-[0-9a-f]{24}>\nA war shows sovereignty\.\n<\/untrusted-[0-9a-f]{24}>/,
    );
    expect(outside).not.toContain("the invasion");
    expect(outside).not.toContain("A war shows sovereignty.");
    expect(exampleFitPrompt({ ...input, examples: [] }).user).toContain(
      "No example labels were submitted.",
    );
  });

  it("treats low concerns as a pass and medium as an advisory fail with the swap", async () => {
    const low = queuedLlm([
      JSON.stringify({
        concerns: [{ category: "wrong-relationship", explanation: "meh", impact: "low" }],
        rationale: "fine",
      }),
    ]);
    expect((await runExampleFitJudge(low.llm, input)).pass).toBe(true);
    const medium = queuedLlm([
      JSON.stringify({
        concerns: [
          {
            category: "avoidable-distress",
            explanation: "heavy",
            impact: "medium",
            gentlerCase: "a recognition dispute",
          },
        ],
        rationale: "swap it",
      }),
    ]);
    expect(await runExampleFitJudge(medium.llm, input)).toEqual({
      gate: "exampleFit",
      pass: false,
      detail: "example-fit=warn (medium) — swap it",
      evidence: ["avoidable-distress: heavy (alternative case: a recognition dispute)"],
    });
  });
});
