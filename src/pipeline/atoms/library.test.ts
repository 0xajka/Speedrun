import { describe, expect, it } from "vitest";
import { buildLibrary, objectivesFrom, openPassages, sealedItems } from "./library.ts";

describe("objectivesFrom", () => {
  it("labels every outline topic in order", () => {
    expect(
      objectivesFrom({
        units: [
          { title: "U1", topics: [{ name: "A" }, { name: "B" }] },
          { title: "U2", topics: [{ name: "C" }] },
        ],
      }),
    ).toEqual([
      { unit: "U1", name: "A", label: "o1" },
      { unit: "U1", name: "B", label: "o2" },
      { unit: "U2", name: "C", label: "o3" },
    ]);
    expect(objectivesFrom(null)).toEqual([]);
    expect(() => objectivesFrom({ topics: [] })).toThrow(/not an outline/);
  });
});

describe("buildLibrary", () => {
  it("orders passages by trust tier, then link and position, and hides the sources of sealed questions", () => {
    const source = (id: string, tier: number, link: string) => ({
      id,
      origin: "web" as const,
      link,
      title: null,
      tier,
      publishedAt: null,
    });
    const passage = (id: string, sourceId: string, position: number) => ({
      id,
      sourceId,
      position,
      text: id,
      embedding: null,
    });
    const library = buildLibrary(
      [source("b", 3, "b"), source("a", 2, "z"), source("exam", 1, "e")],
      [
        passage("b0", "b", 0),
        passage("a1", "a", 1),
        passage("a0", "a", 0),
        passage("q", "exam", 0),
      ],
      new Set(["exam"]),
    );
    expect(library.passages.map((item) => [item.label, item.id])).toEqual([
      ["p1", "q"],
      ["p2", "a0"],
      ["p3", "a1"],
      ["p4", "b0"],
    ]);
    expect(openPassages(library).map((item) => item.id)).toEqual(["a0", "a1", "b0"]);
  });
});

describe("sealedItems", () => {
  it("labels questions by their text, not their ids", () => {
    expect(
      sealedItems([
        { id: "2", text: "B?" },
        { id: "1", text: "A?" },
      ]),
    ).toEqual([
      { id: "1", label: "q1", text: "A?" },
      { id: "2", label: "q2", text: "B?" },
    ]);
  });
});
