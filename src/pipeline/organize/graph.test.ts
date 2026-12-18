import { describe, expect, it } from "vitest";
import { topic } from "./fixtures/topics.ts";
import { laterNeeds, loopsOf, orderTopics } from "./graph.ts";
import type { Need } from "./types.ts";

const need = (from: string, to: string, hard = true): Need => ({
  topic: from,
  needs: to,
  hard,
  reason: "r",
  terms: hard ? ["x"] : [],
});

describe("loopsOf", () => {
  it("finds each group of topics that reach each other", () => {
    const loops = loopsOf(
      ["a", "b", "c", "d", "e"],
      [need("a", "b"), need("b", "c"), need("c", "a"), need("d", "e"), need("e", "d")],
    );
    expect(loops).toEqual([
      ["a", "b", "c"],
      ["d", "e"],
    ]);
  });

  it("finds none in a chain", () => {
    expect(loopsOf(["a", "b"], [need("a", "b")])).toEqual([]);
  });

  it("keeps source order within and between loops joined by a one-way link", () => {
    expect(
      loopsOf(
        ["e", "c", "a", "f", "b", "d", "g"],
        [
          need("a", "b"),
          need("b", "c"),
          need("c", "a"),
          need("a", "b"),
          need("a", "d"),
          need("d", "e"),
          need("e", "d"),
          need("g", "a"),
          need("f", "f"),
        ],
      ),
    ).toEqual([["e", "d"], ["c", "a", "b"], ["f"]]);
  });
});

describe("orderTopics", () => {
  const topics = [
    topic("a", "Alpha", 2, []),
    topic("b", "Beta", 0, []),
    topic("c", "Gamma", 1, []),
  ];

  it("puts needed topics first and keeps source order where free", () => {
    expect(orderTopics(topics, [])).toEqual(["b", "c", "a"]);
    expect(orderTopics(topics, [need("b", "a")])).toEqual(["c", "a", "b"]);
  });

  it("refuses a loop", () => {
    expect(() => orderTopics(topics, [need("a", "b"), need("b", "a")])).toThrow(/loop/);
  });

  it("gives newly unlocked topics their original priority and counts duplicate links once", () => {
    expect(orderTopics(topics, [need("b", "c"), need("b", "c")])).toEqual(["c", "b", "a"]);
  });

  it("reports needs that point forward", () => {
    expect(laterNeeds(["a", "b"], [need("a", "b"), need("b", "a")])).toEqual([need("a", "b")]);
  });
});
