import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { webVtt } from "./captions.ts";
import { board, cell, facts, take } from "./fixtures.test-support.ts";
import { locatePractice } from "./practice.ts";
import { compileStoryboard } from "./storyboard.ts";
import { bindNarration } from "./timeline.ts";
import { byteOffset, voiceTrack } from "./track.ts";

it("measures a cue against the actual spoken form of a numeral", () => {
  const text = "Which group? All ten cases.";
  const words = text.split(" ").map((w, i) => ({ w, s: i, e: i + 0.6 }));
  const n = bindNarration(cell, text, facts, { words, duration: 5 });
  const practice = locatePractice(n, { cue: "Which group?", answer: "All 10 cases." }, []);
  expect(practice).toEqual({ cue: 1, reveal: 3 });
  expect(() => locatePractice(n, { cue: "Which group?", answer: "All 12 cases." }, [])).toThrow(
    /missing/,
  );
});
it("keeps the practice target in the directed shot and makes reviewers catch an early answer", () => {
  const n = take();
  const target = locatePractice(n, { cue: "Which set?", answer: "All positives." }, []);
  const early = board();
  Object.assign(early.parts[0]?.shots[1] ?? {}, { reveal: 5 });
  expect(() => compileStoryboard([{ ...n, practice: target }], early, 3)).toThrow(
    /reveal at word 6/,
  );
  expect(compileStoryboard([{ ...n, practice: target }], board(), 3).report.questions).toBe(1);
});
it("inserts only missing thought time, advances all later captions and maintains exact sample offsets", async () => {
  const takes = [take(), take("next")];
  const plan = compileStoryboard(takes, board(["first", "next"]), 3);
  const { narrations, timeline } = plan;
  expect(plan.report.addedSilence).toBeCloseTo(5.8);
  expect(timeline.clips[1]?.reveal).toBeCloseTo(6.4);
  expect(timeline.narrationStarts[1]).toBeCloseTo(8.2);
  expect(webVtt(narrations, timeline)).toContain("00:00:06.400 -->");
  expect(takes[0]?.duration).toBe(3.5);
  const dir = mkdtempSync(join(tmpdir(), "retime-"));
  try {
    const path = join(dir, "take.pcm");
    await voiceTrack(
      { path, narrations, audioDir: dir, timeline, concurrency: 2 },
      async (_, duration) => {
        expect(duration).toBeCloseTo(3.5);
        return Buffer.alloc(byteOffset(duration), 10);
      },
    );
    const data = readFileSync(path);
    const sample = (t: number) => data[byteOffset(t)];
    expect([sample(3.35), sample(3.6), sample(5.7), sample(6.3), sample(6.41)]).toEqual([
      10, 0, 0, 0, 10,
    ]);
    expect([sample(8.19), sample(8.2), sample(11.7), sample(14)]).toEqual([0, 10, 0, 10]);
    expect(data.length).toBe(byteOffset(timeline.duration));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
it("leaves natural gaps intact and rejects impractical pause requests", () => {
  const n = take();
  expect(compileStoryboard([n], board(), 0.08).report.addedSilence).toBe(0);
  for (const seconds of [-1, NaN, 16])
    expect(() => compileStoryboard([n], board(), seconds)).toThrow(/thinking interval/);
});
