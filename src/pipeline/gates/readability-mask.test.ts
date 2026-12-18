import { describe, expect, it } from "vitest";
import { introducedLabels, maskTerms, narrationGrade } from "./readability-mask.ts";

describe("maskTerms", () => {
  it("masks longest terms first and keeps sentence starts capitalized", () => {
    expect(
      maskTerms("Action potential fires. An action potential spreads.", [
        "action potential",
        "action",
      ]),
    ).toBe("Term fires. An term spreads.");
  });

  it("never masks inside a longer word", () => {
    expect(maskTerms("The statement is clear.", ["state"])).toBe("The statement is clear.");
  });
});

describe("introducedLabels", () => {
  it("finds called / known-as definitions", () => {
    expect(introducedLabels("This gap is called the synaptic cleft.")).toContain(
      "the synaptic cleft",
    );
  });
  it("finds nothing in plain prose", () => {
    expect(introducedLabels("The cell fires.")).toEqual([]);
  });
});

describe("narrationGrade", () => {
  it("drops when course terms are exempted", () => {
    const script = "Neurotransmitter molecules cross the synaptic cleft quickly.";
    expect(narrationGrade(script, ["neurotransmitter", "synaptic cleft"])).toBeLessThan(
      narrationGrade(script, []),
    );
  });
});
