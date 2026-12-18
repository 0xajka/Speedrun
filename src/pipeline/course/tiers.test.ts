import { describe, expect, it } from "vitest";
import {
  firstSplitDepth,
  groupByOverviewRole,
  type TierRow,
  tierOf,
  topLevelRows,
} from "./tiers.ts";

const row = (conceptId: string, parentConceptId: string | null = null): TierRow => ({
  conceptId,
  term: conceptId.toUpperCase(),
  parentConceptId,
});

const chain = [row("frame"), row("a", "frame"), row("b", "frame"), row("a1", "a"), row("a2", "a")];

describe("tierOf", () => {
  it("calls a lone row a singleton", () => {
    expect(tierOf(row("x"), [row("x")])).toEqual({ tier: "singleton", parentTerm: null });
  });

  it("calls a row with children a category", () => {
    expect(tierOf(row("a", "frame"), chain)).toEqual({ tier: "category", parentTerm: null });
  });

  it("gives a leaf its in-LESSON parent's term", () => {
    expect(tierOf(row("a1", "a"), chain)).toEqual({ tier: "leaf", parentTerm: "A" });
  });

  it("treats a parent outside the LESSON as no parent", () => {
    expect(tierOf(row("y", "elsewhere"), [row("x"), row("y", "elsewhere")])).toEqual({
      tier: "leaf",
      parentTerm: null,
    });
  });
});

describe("roadmap tier", () => {
  it("descends a single chain to the first tier that branches", () => {
    const split = groupByOverviewRole(chain);
    expect(split.ancestors.map((r) => r.conceptId)).toEqual(["frame"]);
    expect(split.members.map((r) => r.conceptId)).toEqual(["a", "b"]);
    expect(split.below.map((r) => r.conceptId)).toEqual(["a1", "a2"]);
    expect(firstSplitDepth(chain)).toEqual(["A", "B"]);
  });

  it("keeps the top level when it already branches", () => {
    const rows = [row("x"), row("y"), row("x1", "x")];
    expect(topLevelRows(rows).map((r) => r.conceptId)).toEqual(["x", "y"]);
    expect(groupByOverviewRole(rows).below.map((r) => r.conceptId)).toEqual(["x1"]);
  });

  it("stops at a lone childless row", () => {
    expect(groupByOverviewRole([row("x")]).members.map((r) => r.conceptId)).toEqual(["x"]);
  });
});
