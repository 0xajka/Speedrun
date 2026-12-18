import { describe, expect, it } from "vitest";
import { webVtt } from "./captions.ts";
import { board, cell, concept, facts, take, terms, times } from "./fixtures.test-support.ts";
import { assembleTimeline, bindNarration, frameAt, storyboardSchema } from "./timeline.ts";

describe("narration-locked motion", () => {
  it("synchronizes shots and the answer to spoken words, including pauses and the lead-in", () => {
    const a = take();
    const b = take("again");
    const { clips, chapters, duration } = assembleTimeline([a, b], board(["first", "again"]));
    expect(clips.map((c) => [c.start, c.end])).toEqual([
      [0, 2.5],
      [2.5, 5.3],
      [5.3, 6.8],
      [6.8, 11.6],
    ]);
    expect(chapters).toHaveLength(1);
    expect(duration).toBeCloseTo(11.6);
    expect(frameAt(clips, 2.49).clip.scene.kind).toBe("concept");
    const before = frameAt(clips, 3.49);
    const after = frameAt(clips, 3.51);
    expect(before.clip.scene.kind).toBe("retrieval");
    expect(before.progress).toBeLessThan(before.context.revealAt ?? 0);
    expect(after.progress).toBeGreaterThan(after.context.revealAt ?? 1);
    expect(after.clip.sources).toEqual(["first#1"]);
  });
  it("accepts a fresh take of the same script and follows its new timings", () => {
    const timeline = assembleTimeline([take("first", 1.5)], board());
    expect(timeline.clips[1]?.start).toBe(3.25);
    expect(timeline.clips[1]?.reveal).toBe(4.75);
  });
  it("holds a final frame during the tail instead of slowing all the movement", () => {
    const timeline = assembleTimeline([take()], board());
    expect(frameAt(timeline.clips, timeline.duration - 0.1).progress).toBe(1);
  });
  it("rejects mixed-up or stale inputs", () => {
    expect(() => assembleTimeline([take()], board(["again"]))).toThrow(/first/);
    expect(() => assembleTimeline([take(), take()], board())).toThrow();
    const changed = bindNarration(
      cell,
      terms,
      [{ ...facts[0], id: "first#1", statement: "Different" }],
      { words: times, duration: 3.5 },
    );
    expect(() => assembleTimeline([changed], board())).toThrow(/changed/);
  });
  it.each([
    [{ word: 0 }, "word"],
    [{ word: 1 }, "order"],
    [{ word: 8 }, "word"],
    [{ reveal: 4 }, "reveal"],
    [{ reveal: 8 }, "reveal"],
    [{ atoms: [2] }, "atom"],
    [{ atoms: [1, 1] }, "atom"],
    [{ scene: concept }, "reveal"],
  ])("rejects invalid timing or atom references %j", (change, issue) => {
    const b = board();
    Object.assign(b.parts[0]?.shots[1] ?? {}, change);
    expect(() => assembleTimeline([take()], storyboardSchema.parse(b))).toThrow(
      new RegExp(issue, "i"),
    );
  });
  it("rejects extraneous scene commands, invalid timings and unknown words", () => {
    const b = board();
    Object.assign(b.parts[0]?.shots[0]?.scene ?? {}, { markup: "<image/>" });
    expect(() => storyboardSchema.parse(b)).toThrow();
    expect(() => bindNarration(cell, terms, facts, { duration: 2, words: times })).toThrow(
      /timing/,
    );
    expect(() =>
      bindNarration(cell, terms, facts, { duration: 4, words: times.toReversed() }),
    ).toThrow(/timing/);
    expect(() => bindNarration(cell, terms, facts, { duration: Number.NaN, words: times })).toThrow(
      /duration/,
    );
  });
});
it("starts a new caption on the answer word, including when no punctuation signals the split", () => {
  const raw = "Count the hits then think all positives";
  const words = times.map((w, i) => ({ ...w, w: raw.split(" ")[i] ?? "" }));
  const n = bindNarration(cell, raw, facts, { words, duration: 3.5 });
  const source = board();
  const part = source.parts[0];
  if (!part) throw new Error("missing part");
  part.fingerprint = n.fingerprint;
  const timeline = assembleTimeline([n], source);
  const vtt = webVtt([n], timeline);
  expect(vtt).toContain("00:00:01.000 --> 00:00:02.500\nCount the hits");
  expect(vtt).toContain("00:00:02.500 --> 00:00:03.500\nthen think");
  expect(vtt).toContain("00:00:03.500 --> 00:00:04.520\nall positives");
});
