import { describe, expect, it } from "vitest";
import { heuristicFk, maskedGrade, removeLabels } from "./fk-adjust.ts";

describe("removeLabels", () => {
  it("replaces whole-word terms only", () => {
    expect(removeLabels("The nation is international.", ["nation"])).toBe(
      "The go is international.",
    );
  });
});

describe("maskedGrade", () => {
  it("subtracts the glossary delta from the production grade", () => {
    const script = "Neurotransmitters cross the synapse.";
    const { adjusted, delta } = maskedGrade(10, script, ["Neurotransmitters"]);
    expect(delta).toBeGreaterThan(0);
    expect(adjusted).toBeCloseTo(10 - delta);
  });

  it("never raises the grade", () => {
    expect(maskedGrade(5, "A cat sat.", ["dog"])).toEqual({ adjusted: 5, delta: 0 });
  });

  it("scores empty text as zero", () => {
    expect(heuristicFk("")).toBe(0);
  });
});
