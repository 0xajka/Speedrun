import { expect, it } from "vitest";
import { take } from "./fixtures.test-support.ts";
import { routePoint } from "./route.ts";
import { compileStoryboard } from "./storyboard.ts";
import { frameAt } from "./timeline.ts";

function plan(words: number[], pace = 1) {
  const n = take("route", pace);
  return compileStoryboard([n], {
    format: "motion-storyboard-v1",
    parts: [
      {
        id: n.cell.id,
        fingerprint: n.fingerprint,
        shots: [
          {
            word: 1,
            atoms: [1],
            scene: {
              kind: "route",
              actor: "dolly",
              title: "Out and back",
              unit: "m",
              readout: "both",
              distanceLabel: "Distance",
              positionLabel: "Position",
              points: words.map((word, i) => ({ word, position: [0, 6, 4][i] })),
            },
          },
          {
            word: 7,
            atoms: [1],
            scene: {
              kind: "concept",
              subject: { label: "Distance", icon: "path" },
              detail: "Count the whole trip.",
            },
          },
        ],
      },
    ],
  });
}

it.each([0.5, 1, 1.6])(
  "times positions to each word at pace %d without introducing a measured speed",
  (pace) => {
    const { timeline, report } = plan([2, 4, 6], pace);
    const checkpoints = [
      { word: 2, position: 0, displacement: 0, distance: 0 },
      { word: 4, position: 6, displacement: 6, distance: 6 },
      { word: 6, position: 4, displacement: 4, distance: 8 },
    ];
    expect(report.calculations).toEqual([
      { shot: 1, kind: "route", distanceUnit: "m", checkpoints },
    ]);
    for (const { word, ...point } of checkpoints) {
      const { clip, context, progress } = frameAt(timeline.clips, 1 + (word - 1) * 0.5 * pace);
      if (clip.scene.kind !== "route" || !context.routeStops) throw new Error("Missing route cues");
      expect(routePoint(clip.scene, progress, context.routeStops)).toEqual(point);
    }
  },
);

it("refuses a turn after the cut, duplicate cues and stops too close to show", () => {
  expect(() => plan([1, 3, 7])).toThrow(/outside the shot/);
  expect(() => plan([1, 3, 3])).toThrow(/increasing spoken word cues/);
  expect(() => plan([1, 2, 3], 0.01)).toThrow(/frame for a route cue/);
});
