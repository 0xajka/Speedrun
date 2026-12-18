import { describe, expect, it } from "vitest";
import { allowOneComparison, comparisonVocabulary } from "./wm-exception.ts";

const failing = { gate: "workingMemory", pass: false, detail: "4 novel", evidence: ["cut x"] };
const four = (extra: string) => ({
  count: 4,
  elements: [
    { text: "ion definition", novel: true },
    { text: "charge sign", novel: true },
    { text: "salt crystal example", novel: true },
    { text: extra, novel: true },
  ],
});
const topic = {
  kind: "topic" as const,
  wordCount: 90,
  cap: 3,
  permittedComparisons: ["neutral atom"],
  assignedComparisons: [] as string[],
};

describe("allowOneComparison", () => {
  it("does not spend the comparison slot on a shared word or a previously taught element", () => {
    const options = { ...topic, assignedComparisons: ["negative reinforcement"] };
    expect(allowOneComparison(failing, four("reinforcement"), options)).toBe(failing);
    expect(allowOneComparison(failing, four("negative reinforcement"), options).pass).toBe(true);
    const old = four("negative reinforcement");
    for (const element of old.elements) element.novel = false;
    expect(allowOneComparison(failing, old, options)).toBe(failing);
  });

  it("keeps the cap when the topic's own case is another topic's counterexample", () => {
    const terms = comparisonVocabulary(
      {
        assignments: [
          {
            key: "periodic-sound",
            positive: { label: "A ticking clock", reason: "", subtype: false },
          },
          {
            key: "continuous-noise",
            positive: { label: "A running fan", reason: "", subtype: false },
          },
        ],
        counterexamples: [
          {
            target: "periodic-sound",
            label: "A running fan",
            property: "the sound has no clear gaps",
          },
          {
            target: "continuous-noise",
            label: "A ticking clock",
            property: "the ticks occur one at a time",
          },
          { target: "some-other-lesson", label: "An unrelated case", property: "one more topic" },
        ],
      },
      "Continuous noise",
      "continuous-noise",
    );
    expect(terms).toEqual(["periodic sound", "A ticking clock"]);
    const audit = four("A running fan makes steady noise.");
    audit.elements.push({ text: "Periodic sound repeats at fixed intervals.", novel: false });
    const result = allowOneComparison(failing, audit, {
      ...topic,
      wordCount: 73,
      permittedComparisons: terms,
      assignedComparisons: ["Periodic sound"],
    });
    expect(result).toBe(failing);
    expect(result.evidence).toEqual(["cut x"]);
  });

  it("allows a comparison partner in slot four regardless of word count", () => {
    const gate = allowOneComparison(failing, four("the neutral atom contrast"), {
      ...topic,
      assignedComparisons: ["neutral atom"],
    });
    expect(gate.pass).toBe(true);
    expect(gate.evidence).toEqual([]);
  });

  it("passes the licensed contrast only at 75 words or fewer", () => {
    expect(allowOneComparison(failing, four("neutral atom"), topic).pass).toBe(false);
    expect(
      allowOneComparison(failing, four("neutral atom"), { ...topic, wordCount: 75 }).pass,
    ).toBe(true);
  });

  it("never rescues an unlicensed extra element, an intro, or a count above cap + 1", () => {
    expect(
      allowOneComparison(failing, four("photosynthesis"), { ...topic, wordCount: 60 }).pass,
    ).toBe(false);
    expect(
      allowOneComparison(failing, four("neutral atom"), {
        ...topic,
        kind: "lesson",
        wordCount: 60,
      }).pass,
    ).toBe(false);
    expect(
      allowOneComparison(
        failing,
        { ...four("neutral atom"), count: 5 },
        { ...topic, wordCount: 60 },
      ).pass,
    ).toBe(false);
  });
});

describe("comparisonVocabulary", () => {
  it("collects sibling picks and near-miss entities, skipping the topic's own pick", () => {
    const choices = comparisonVocabulary(
      {
        assignments: [
          { key: "ion", positive: { label: "table salt", reason: "charged", subtype: false } },
          { key: "electron", positive: { label: "static shock", reason: "", subtype: false } },
        ],
        counterexamples: [
          { target: "ion", label: "neutral atom", property: "no net charge" },
          { target: "electron", label: "excluded", property: "a different property" },
        ],
      },
      "ion",
      "ion",
    );
    expect(choices).toEqual(["electron", "static shock", "neutral atom"]);
  });
});
