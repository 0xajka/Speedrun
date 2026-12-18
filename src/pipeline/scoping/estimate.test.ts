import { describe, expect, it } from "vitest";
import {
  buildEstimate,
  estimateSize,
  FALLBACK_TREE_STAGES,
  type StageSample,
  stageTimesFrom,
} from "./estimate.ts";

const sample = (stage: string, minutes: number, topics: number, goalKind = "exam") => ({
  stage,
  goalKind,
  minutes,
  topics,
});

describe("stageTimesFrom", () => {
  it("uses the fallback table only when no finished run has a time for the stage", () => {
    expect(stageTimesFrom([], "exam")).toEqual(FALLBACK_TREE_STAGES);
  });

  it("takes each stage's per-topic time from stored runs, quartiles for the range", () => {
    const samples: StageSample[] = [
      sample("atoms.extract", 4 + 10, 10),
      sample("atoms.extract", 4 + 20, 10),
      sample("atoms.extract", 4 + 30, 10),
    ];
    const [, extract] = stageTimesFrom(samples, "exam");
    expect(extract).toEqual({
      stage: "atoms.extract",
      startMinutes: 4,
      perTopic: { low: 1.5, high: 2.5 },
    });
  });

  it("prefers runs of the same goal kind and falls back to every kind", () => {
    const samples = [sample("organize.course", 11, 10, "skill"), sample("organize.course", 21, 10)];
    expect(stageTimesFrom(samples, "skill")[2]?.perTopic).toEqual({ low: 1, high: 1 });
    expect(stageTimesFrom(samples, "interest")[2]?.perTopic).toEqual({ low: 1.25, high: 1.75 });
  });

  it("keeps a stage with no fallback only when runs measured it", () => {
    expect(stageTimesFrom([], null, ["lesson.voice"])).toEqual([]);
    expect(stageTimesFrom([sample("lesson.voice", 6, 3)], null, ["lesson.voice"])).toEqual([
      { stage: "lesson.voice", startMinutes: 0, perTopic: { low: 2, high: 2 } },
    ]);
  });
});

describe("estimateSize", () => {
  it("computes the size and the build range from the outline's topic count", () => {
    expect(estimateSize(28)).toEqual({
      topics: { low: 21, high: 35 },
      lessonMinutes: { low: 14, high: 22 },
      minutesToTree: { low: 42, high: 52 },
      build: {
        lowMinutes: 42,
        highMinutes: 52,
        byStage: {
          "research.library": { low: 22, high: 22 },
          "atoms.extract": { low: 18, high: 27 },
          "organize.course": { low: 2, high: 3 },
        },
      },
    });
    expect(estimateSize(0).topics).toEqual({ low: 1, high: 2 });
  });

  it("changes with stored stage times instead of fixed constants", () => {
    const slow = stageTimesFrom([sample("research.library", 82, 20)], "exam");
    const fallback = estimateSize(20);
    const measured = estimateSize(20, slow);
    expect(measured.build.byStage["research.library"]).toEqual({ low: 67, high: 97 });
    expect(measured.build.lowMinutes).toBeGreaterThan(fallback.build.lowMinutes);
  });

  it("lets stored times bring a stage below its fallback start", () => {
    const quick = stageTimesFrom(
      [sample("research.library", 8, 20), sample("research.library", 10, 30)],
      "exam",
    );
    expect(estimateSize(20, quick).build.byStage["research.library"]).toEqual({ low: 9, high: 9 });
  });
});

it("sums stage ranges into the build estimate", () => {
  expect(
    buildEstimate({ low: 2, high: 4 }, [
      { stage: "a", startMinutes: 1, perTopic: { low: 1, high: 2 } },
      { stage: "b", startMinutes: 0, perTopic: { low: 0.5, high: 0.5 } },
    ]),
  ).toEqual({
    lowMinutes: 4,
    highMinutes: 11,
    byStage: { a: { low: 3, high: 9 }, b: { low: 1, high: 2 } },
  });
});
