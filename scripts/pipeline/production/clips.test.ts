import { expect, it } from "vitest";
import { board, take } from "../../../src/pipeline/video/motion/fixtures.test-support.ts";
import { planPlayback } from "./clips.ts";

it("renders each script from the first frame in teaching order even with a shuffled board", () => {
  const first = take();
  const second = take("second");
  const recap = take("closing");
  const result = planPlayback(
    [first, second, { ...recap, cell: { ...recap.cell, kind: "recap" } }],
    board(["second", "closing", "first"]),
    "Recall",
    true,
  );
  expect(result.index).toMatchObject({
    playlist: ["first", "second", "closing"],
    topics: [
      { src: "clip-01.mp4", captions: "clip-01.vtt", offset: 0 },
      { src: "clip-02.mp4", captions: "clip-02.vtt" },
    ],
    introductions: [{ src: "clip-03.mp4", captions: "clip-03.vtt" }],
  });
  expect(result.videos.map((v) => v.stem)).toEqual(["clip-01", "clip-02", "clip-03"]);
  let frames = 0;
  for (const [i, video] of result.videos.entries()) {
    const { timeline, report, narrations } = video.plan;
    expect(report.scripts).toBe(1);
    expect(report.addedSilence).toBeCloseTo(2.9);
    expect(narrations[0]?.cell.id).toBe(result.clips[i]?.id);
    expect(timeline.segments[0]?.start).toBe(0);
    expect(timeline.narrationStarts).toEqual([1]);
    expect(result.clips[i]?.seconds).toBe(report.seconds);
    expect(result.clips[i]?.offset).toBeCloseTo(frames / report.fps);
    frames += report.frames;
  }
  expect(result.plan.report.frames).toBe(frames);
  expect(result.plan.report.addedSilence).toBeCloseTo(8.7);
});

it("counts lead, tail and retrieval pauses before accepting a clip", () => {
  const slow = { ...take(), duration: 29 };
  expect(() => planPlayback([slow], board(), "Recall", true)).toThrow(/35 seconds/);
  const lesson = planPlayback([slow], board(), "Recall");
  expect(lesson.clips[0]?.src).toMatch(/^lesson\.mp4#t=0,/u);
  expect(lesson.videos.map((m) => m.stem)).toEqual(["lesson"]);
});
