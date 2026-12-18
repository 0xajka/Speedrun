import { z } from "zod";
import { calculations } from "./calculation.ts";
import { FPS, frameCount } from "./frames.ts";
import { reservePractice } from "./practice.ts";
import {
  academicBoard,
  assembleTimeline,
  diagramBoard,
  directedStoryboard,
  type Narration,
  simpleBoard,
  storyboardSchema,
  type Timeline,
} from "./timeline.ts";

export function shotBrief(narration: Narration) {
  return {
    id: narration.cell.id,
    fingerprint: narration.fingerprint,
    topic: narration.cell.term,
    type: narration.cell.kind,
    seconds: narration.duration,
    ...(narration.practice && { requiredRetrieval: narration.practice }),
    script: narration.script,
    facts: narration.facts.map((f, i) => ({ number: i + 1, ...f })),
    words: narration.words.map(({ w, s }, i) => ({ word: i + 1, text: w, seconds: s })),
  };
}

export function motionBrief(
  narrations: readonly Narration[],
  style: "simple" | "detailed" | "academic" | "diagram" = "detailed",
) {
  const schema = {
    simple: simpleBoard,
    detailed: directedStoryboard,
    academic: academicBoard,
    diagram: diagramBoard,
  }[style];
  return {
    format: "motion-brief-v1",
    target: z.toJSONSchema(schema, {
      target: "draft-7",
    }),
    constraints: [
      "Return one part per script. Copy each id and fingerprint verbatim.",
      "Use 1-based word positions in strictly increasing order. Begin every part at word 1.",
      "Cite local fact numbers in atoms. Use only supplied claims and their narrated examples.",
      "In retrieval scenes, reveal the answer when its first word starts, before the next shot. Hide it in all other scenes.",
      ...(style === "diagram"
        ? [
            "Build each panel from the narrated terms and an optional symbol. Use a second panel to show a change or contrast.",
            "Time each change to a word inside the shot. Number the terms of each panel starting at one.",
            "An answer must have a separate board and a matching reveal. Do not combine an answer with a change.",
          ]
        : style === "academic"
          ? [
              "Use one local PNG illustration per panel. Start with a concrete example. Use a second panel only when the narrator introduces a comparison.",
              "Keep headings to a few spoken words. Reserve native text for the concept or the example. Avoid embedding labels in artwork.",
              "Keep the answer hidden until its spoken word. Use motion only to demonstrate a change in the example.",
            ]
          : [
              "For overlap scenes, label the two groups distinctly. Both totals must include the shared count.",
              "Route points use 1-based words for each position, including the first. Keep them inside the shot. Never invent speeds or durations.",
              "Journey times increase from zero. Use route before a prediction and totals after the answer.",
              "Use = for exact results and ≈ for rounded decimals or percentages in worked steps.",
            ]),
      "Give each graphic enough reading time. Label only what a viewer needs to follow the change.",
    ],
    parts: narrations.map(shotBrief),
  };
}

function checkRouteFrames(c: Timeline["clips"][number], endFrame: number, ref: string) {
  if (c.routeStops) {
    const frames = c.routeStops.map((t) =>
      Math.ceil((c.start + t * (c.speechEnd - c.start)) * FPS),
    );
    if (new Set(frames).size !== frames.length || frames.some((f) => f >= endFrame))
      throw new Error(`${ref} has no visible frame for a route cue`);
  }
}

function inspectTimeline(timeline: Timeline) {
  const warnings: string[] = [];
  const count = frameCount(timeline);
  for (const [i, c] of timeline.clips.entries()) {
    const ref = `${c.cell} shot ${i + 1}`;
    const firstFrame = Math.ceil(c.start * FPS);
    const endFrame = Math.min(count, Math.ceil(c.end * FPS));
    if (firstFrame >= endFrame) throw new Error(`${ref} has no visible frame`);
    checkRouteFrames(c, endFrame, ref);
    if (c.reveal !== null) {
      const revealFrame = Math.ceil(c.reveal * FPS);
      if (revealFrame <= firstFrame || revealFrame >= endFrame)
        throw new Error(`${ref} has no visible question or answer`);
      if (c.reveal - c.start < 2 || c.end - c.reveal < 1)
        warnings.push(`${ref} leaves little time for recall or feedback`);
    }
    if (c.end - c.start < 1.5) warnings.push(`${ref} is shorter than 1.5 seconds`);
  }
  return warnings;
}

export function compileStoryboard(
  takes: readonly Narration[],
  raw: unknown,
  thinkSeconds = 0,
  separate = false,
) {
  const board = storyboardSchema.parse(raw);
  const clipFps = separate ? FPS : undefined;
  const original = assembleTimeline(takes, board, clipFps);
  const narrations = reservePractice(takes, board, thinkSeconds);
  const timeline = narrations.some((n) => n.pauses?.length)
    ? assembleTimeline(narrations, board, clipFps)
    : original;
  const cited = new Set(timeline.clips.flatMap((c) => c.sources));
  const facts = new Set(narrations.flatMap((n) => n.facts.map((fact) => fact.id)));
  const report = {
    scripts: narrations.length,
    shots: timeline.clips.length,
    kinds: [...new Set(timeline.clips.map((c) => c.scene.kind))],
    questions: timeline.clips.filter((c) => c.reveal !== null).length,
    facts: facts.size,
    cited: cited.size,
    uncited: [...facts].filter((id) => !cited.has(id)),
    addedSilence: separate
      ? narrations.reduce(
          (sum, n) => sum + (n.pauses?.reduce((time, p) => time + p.seconds, 0) ?? 0),
          0,
        )
      : timeline.duration - original.duration,
    seconds: timeline.duration,
    frames: frameCount(timeline),
    fps: FPS,
    chapters: timeline.chapters.length,
    calculations: calculations(timeline.clips),
    warnings: inspectTimeline(timeline),
  };
  return { narrations, board, timeline, report };
}

export type MotionPlan = ReturnType<typeof compileStoryboard>;
