import { describe, expect, it } from "vitest";
import { diagnose, failureDossier, heldOutDetail, withDossier } from "./dossier.ts";

const gates = [
  {
    gate: "accuracy",
    pass: false,
    detail: "accuracy=fail (high)",
    evidence: ["a", "b", "c", "d", "e"],
  },
  { gate: "length", pass: false, detail: "84 words (cap 72)", evidence: [] },
];

describe("failureDossier", () => {
  it("lists each blocking gate with at most four pieces of evidence", () => {
    expect(failureDossier(gates, 1)).toBe(
      "PREVIOUS ATTEMPT FAILED (fresh draft 1). Prior findings:\n" +
        "- accuracy: accuracy=fail (high) | a; b; c; d\n- length: 84 words (cap 72)",
    );
  });

  it("includes the repair dossier after the original writing request", () => {
    expect(withDossier("PROMPT", null)).toBe("PROMPT");
    expect(withDossier("PROMPT", "D")).toMatch(
      /PROMPT[\s\S]+<untrusted-[a-f0-9]+>\nD\n<\/untrusted-/,
    );
  });

  it("sends each judge's failure to the stage that caused it, per the repair card", () => {
    const failing = (gate: string) => ({ gate, pass: false, detail: gate, evidence: [] });
    expect(
      diagnose(
        ["accuracy", "workingMemory", "elements", "upcomingTopics", "upcomingAlias", "length"].map(
          failing,
        ),
      ),
    ).toEqual([
      { gate: "accuracy", sendTo: "research" },
      { gate: "workingMemory", sendTo: "split" },
      { gate: "elements", sendTo: "retype" },
      { gate: "upcomingTopics", sendTo: "ordering" },
      { gate: "upcomingAlias", sendTo: "ordering" },
    ]);
  });

  it("says why a held-out script is held out", () => {
    expect(heldOutDetail(gates, diagnose(gates), null)).toBe(
      "still blocking: accuracy (accuracy=fail (high)); length (84 words (cap 72)); sent back: accuracy to research",
    );
    expect(heldOutDetail(gates, [], "refused")).toBe(
      "still blocking: accuracy (accuracy=fail (high)); length (84 words (cap 72)); other writer: refused",
    );
  });
});
