import { describe, expect, it } from "vitest";
import { blockingFails, isSuggestion } from "./advisory.ts";
import { gateResult } from "./gate-result.ts";

describe("isSuggestion", () => {
  it("knows the advisory set and the house gates", () => {
    expect(isSuggestion("exampleCount", "topic")).toBe(true);
    expect(isSuggestion("houseDash", "topic")).toBe(true);
    expect(isSuggestion("accuracy", "topic")).toBe(false);
  });
  it.each(["topic", "lesson"] as const)("applies the s5 judge table to a %s", (kind) => {
    for (const name of [
      "accuracy",
      "workingMemory",
      "elements",
      "upcomingTopics",
      "upcomingAlias",
      "exampleFit",
    ]) {
      const failed = gateResult(name, false, "finding");
      expect(blockingFails([failed], kind), name).toEqual(name === "exampleFit" ? [] : [failed]);
      expect(blockingFails([{ ...failed, pass: true }], kind), name).toEqual([]);
    }
  });
});

describe("blockingFails", () => {
  it("keeps only failing blocking gates", () => {
    const gates = [
      gateResult("length", false, ""),
      gateResult("exampleCount", false, ""),
      gateResult("marker", true, ""),
    ];
    expect(blockingFails(gates, "topic").map((g) => g.gate)).toEqual(["length"]);
  });
});
