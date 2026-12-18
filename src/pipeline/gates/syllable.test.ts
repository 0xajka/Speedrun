import { describe, expect, it } from "vitest";
import { countSyllables } from "./syllable.ts";

describe("countSyllables", () => {
  it.each([
    ["neuron", 2],
    ["people", 2],
    ["peoples", 2],
    ["recipes", 3],
    ["hippocampus", 4],
    ["biology", 4],
    ["created", 3],
    ["naïve", 2],
    ["it's", 1],
    ["a", 1],
  ])("counts %s as %i", (word, expected) => {
    expect(countSyllables(word)).toBe(expected);
  });

  it("sums the words of a phrase and skips digits", () => {
    expect(countSyllables("the neuron fires 1854")).toBe(4);
  });

  it("never reads prototype keys as problematic words", () => {
    expect(countSyllables("constructors")).toBe(3);
  });
});
