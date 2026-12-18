import { describe, expect, it } from "vitest";
import { isSuggestion } from "./advisory.ts";
import { houseLint } from "./house-lint.ts";

const failing = (script: string, kind: "topic" | "lesson") =>
  houseLint(script, kind)
    .filter((g) => !g.pass)
    .map((g) => g.gate);

describe("houseLint", () => {
  it("passes a clean three-paragraph topic", () => {
    expect(
      failing("A neuron fires.\n\nA toe moves.\n\nA neuron differs from glia.", "topic"),
    ).toEqual([]);
  });

  it("flags each house rule", () => {
    const script =
      "A neuron isn't a wire, it's a cell; picture it — most people do. " +
      "This sentence keeps going and going with many many words until it runs well past the twenty five word limit set by the house for every single script.";
    expect(failing(script, "topic")).toEqual([
      "houseSemicolon",
      "houseDash",
      "houseViewerNarration",
      "houseMostPeople",
      "houseContrastNegation",
      "houseSentenceLength",
      "houseParagraphs",
    ]);
  });

  it("skips the topic shape rules for intros and is advisory", () => {
    expect(houseLint("One.", "lesson").map((g) => g.gate)).not.toContain("houseParagraphs");
    expect(houseLint("One.", "lesson").every((g) => isSuggestion(g.gate, "lesson"))).toBe(true);
  });

  it("counts words against the topic cap", () => {
    const long = Array.from({ length: 101 }, () => "word").join(" ");
    expect(failing(`${long}.\n\nB.\n\nC.`, "topic")).toContain("houseWordCount");
  });
});
