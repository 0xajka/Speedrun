import { join } from "node:path";
import { sha256 } from "../../../src/pipeline/run/inputs-hash.ts";
import type { Narration } from "../../../src/pipeline/video/motion/timeline.ts";
import { bindReferences } from "../production/references.ts";
import type { Attempt } from "../production/workspace.ts";
import { railNarration } from "./command.ts";
import { type RailReport, renderRail } from "./renderer.ts";
import { railTimeline } from "./timeline.ts";

const scenes = [
  ["intro", 0],
  ["example", 0],
  ["return", 0],
  ["inspector", 1],
  ["roundTrip", 1],
  ["recap", 2],
] as const;

function railShots(
  timeline: ReturnType<typeof railTimeline>,
  takes: readonly Narration[],
  report: RailReport,
) {
  let next = 0;
  const shots = scenes.map(([name, part], i) => {
    const take = takes[part];
    if (!take) throw new Error(`Rail motion: missing take ${part + 1}`);
    const firstFrame = next;
    next += report.motion.frames[name];
    const words = timeline.parts[part]?.words ?? [];
    const first = words.findIndex((word) => word.s >= firstFrame / report.fps);
    const after = words.findIndex((word) => word.s >= next / report.fps);
    const lastWord = after < 0 ? words.length : after;
    if (first < 0 || first >= lastWord) throw new Error(`Rail motion: no narration for ${name}`);
    return {
      firstWord: first + 1,
      lastWord,
      transcript: words
        .slice(first, lastWord)
        .map((w) => w.w)
        .join(" "),
      number: i + 1,
      cell: take.cell.id,
      topic: take.cell.term,
      firstFrame,
      lastFrame: next - 1,
      start: firstFrame / report.fps,
      end: next / report.fps,
      reveal: null,
      sources: take.facts.map((fact) => fact.id),
      scene: { kind: "rail", name },
    };
  });
  if (next !== report.frames) throw new Error("Rail motion: incomplete scene timeline");
  for (const { id, words } of timeline.parts) {
    const count = shots
      .filter((shot) => shot.cell === id)
      .reduce((total, shot) => total + shot.lastWord - shot.firstWord + 1, 0);
    if (count !== words.length) throw new Error(`Rail motion: incomplete transcript for ${id}`);
  }
  return shots;
}

export function railIndex(takes: readonly Narration[], report: RailReport) {
  const timeline = railTimeline(takes);
  const parts = timeline.parts.map(({ id, kind, script, start, end }, i) => ({
    id,
    kind,
    start,
    end,
    title: takes[i]?.cell.term,
    fingerprint: takes[i]?.fingerprint,
    scriptSha256: sha256(script),
    practice: null,
  }));
  const shots = railShots(timeline, takes, report);
  return {
    format: "lesson-index-v1",
    source: "supplied-course",
    fps: report.fps,
    seconds: report.duration,
    frames: report.frames,
    facts: bindReferences(
      takes.flatMap((n) => n.facts),
      null,
    ),
    parts,
    shots,
  };
}

export async function produceRail(run: Attempt, takes: readonly Narration[]) {
  run.step("storyboard");
  run.output.write("08-storyboard.json", railTimeline(takes));
  const out = join(run.dir, "lesson.mp4");
  const result = await renderRail(takes, { type: "film", out }, async () => {
    run.step("video");
    return railNarration(run.dir, takes, join(run.dir, "video", "distance-and-displacement.mp4"));
  });
  if (!("report" in result)) throw new Error("Rail motion: no video");
  run.output.write("lesson.sources.json", railIndex(takes, result.report));
  run.include("video", "lesson.mp4", "lesson.srt", "lesson.vtt", "lesson.motion.json");
  run.output.log(`rail: ${result.report.frames} frames, ${result.captionedWords} captioned words`);
  return { status: "ready", stage: "video" } as const;
}
