import { describe, expect, it } from "vitest";
import { topic } from "./fixtures/topics.ts";
import { orderTopics } from "./graph.ts";
import { breakLoops, type LoopChoice } from "./loops.ts";
import { hardNeeds } from "./terms.ts";
import type { Need } from "./types.ts";

const antigen = topic("ag", "Antigen", 0, ["An antigen makes an antibody bind."]);
const antibody = topic("ab", "Antibody", 1, ["An antibody binds an antigen."]);
const choice = (action: LoopChoice["action"]): LoopChoice => ({
  action,
  name: "Antigens and antibodies",
  learnerCan: "define both",
});

describe("breakLoops", () => {
  it("bridges a hard loop: definitions move into a new first topic", async () => {
    const asked: string[] = [];
    const graph = await breakLoops(
      { topics: [antigen, antibody], needs: hardNeeds([antigen, antibody]) },
      async (pair) => {
        asked.push(pair.map((t) => t.name).join("+"));
        return choice("bridge");
      },
    );
    expect(asked).toEqual(["Antigen+Antibody"]);
    const bridge = graph.topics.find((t) => t.made === "bridge");
    expect(bridge?.atoms.map((a) => a.kind)).toEqual(["definition", "definition"]);
    expect(bridge?.from).toEqual(["ag", "ab"]);
    expect(
      graph.topics.filter((t) => t.id !== bridge?.id).map((t) => [t.id, t.made, t.atoms.length]),
    ).toEqual([
      ["ag", "trimmed", 1],
      ["ab", "trimmed", 1],
    ]);
    expect(orderTopics(graph.topics, graph.needs)[0]).toBe(bridge?.id);
    expect(graph.log).toEqual(["bridged Antigen and Antibody as Antigens and antibodies"]);
  });

  it("merges when asked, or when a bridge would leave a topic empty", async () => {
    const bare = topic("b2", "Antibody", 1, [], {
      atoms: [
        {
          id: "x",
          statement: "Antibody is bound to an antigen.",
          kind: "definition",
          notation: false,
        },
      ],
    });
    for (const [pair, action] of [
      [[antigen, antibody], "merge"],
      [[antigen, bare], "bridge"],
    ] as const) {
      const graph = await breakLoops({ topics: [...pair], needs: hardNeeds([...pair]) }, async () =>
        choice(action),
      );
      expect(graph.topics.map((t) => [t.id, t.made, t.name])).toEqual([
        ["ag", "merged", "Antigens and antibodies"],
      ]);
      expect(graph.needs).toEqual([]);
    }
  });

  it("drops the soft link that points against the source order, by code", async () => {
    const a = topic("a", "Alpha", 0, []);
    const b = topic("b", "Beta", 1, []);
    const c = topic("c", "Gamma", 2, []);
    const needs: Need[] = [
      { topic: "a", needs: "c", hard: false, reason: "r", terms: [] },
      { topic: "c", needs: "b", hard: true, reason: "r", terms: ["beta"] },
      { topic: "b", needs: "a", hard: false, reason: "r", terms: [] },
    ];
    const graph = await breakLoops({ topics: [a, b, c], needs }, async () => {
      throw new Error("no model call for a soft loop");
    });
    expect(graph.needs.map((n) => `${n.topic}>${n.needs}`)).toEqual(["c>b", "b>a"]);
    expect(graph.log[0]).toMatch(/dropped link: Alpha needs Gamma/);
  });

  it("drops the weakest hard link in a loop with no mutual pair", async () => {
    const t = [topic("a", "A1", 0, []), topic("b", "B1", 1, []), topic("c", "C1", 2, [])];
    const needs: Need[] = [
      { topic: "a", needs: "b", hard: true, reason: "r", terms: ["x", "y"] },
      { topic: "b", needs: "c", hard: true, reason: "r", terms: ["x"] },
      { topic: "c", needs: "a", hard: true, reason: "r", terms: ["x", "y"] },
    ];
    const graph = await breakLoops({ topics: t, needs }, async () => choice("merge"));
    expect(graph.needs.map((n) => `${n.topic}>${n.needs}`)).toEqual(["a>b", "c>a"]);
  });

  it("chooses the first mutual pair in reading order even if its links arrive last", async () => {
    const topics = [topic("a", "A", 0, []), topic("c", "C", 1, []), topic("b", "B", 2, [])];
    const needs = ["b", "c"].flatMap((id) => [
      { topic: "a", needs: id, hard: true, reason: "r", terms: ["x"] },
      { topic: id, needs: "a", hard: true, reason: "r", terms: ["x"] },
    ]);
    const pairs: string[][] = [];
    await breakLoops({ topics, needs }, async (pair) => {
      pairs.push(pair.map((member) => member.id));
      return choice("merge");
    });
    expect(pairs).toEqual([
      ["a", "c"],
      ["a", "b"],
    ]);
  });

  it("drops a link by code when the same loop comes back", async () => {
    const t = [topic("a", "A1", 0, []), topic("b", "B1", 1, []), topic("c", "C1", 2, [])];
    const link = (from: string, to: string, hard: boolean): Need => ({
      topic: from,
      needs: to,
      hard,
      reason: "r",
      terms: hard ? ["x"] : [],
    });
    const needs = [
      link("a", "b", false),
      link("b", "c", false),
      link("c", "a", false),
      link("a", "c", true),
      link("c", "b", true),
      link("b", "a", true),
    ];
    const graph = await breakLoops({ topics: t, needs }, async () => choice("merge"));
    expect(graph.log.some((line) => line.includes("the same loop came back"))).toBe(true);
    expect(() => orderTopics(graph.topics, graph.needs)).not.toThrow();
  });
});
