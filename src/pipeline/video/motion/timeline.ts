import type { WordsFile } from "../../audio/words-file.ts";
import { sha256 } from "../../run/inputs-hash.ts";
import type { ScriptCell } from "../../run/scripts/script-cell.ts";
import { planSegments, type Segment, unitChapters } from "../segments.ts";
import { changeTime, revealTime, routeTimes, timeAt } from "./cue-times.ts";
import { isTopicLabel, type Scene, type SceneContext } from "./scene-schema.ts";
import type { Fact, Narration, Storyboard } from "./shot-sheet.ts";

export {
  academicBoard,
  diagramBoard,
  diagramShots,
  directedStoryboard,
  type Fact,
  type Narration,
  type PracticeGap,
  type ShotSheet,
  type SimpleBoard,
  type Storyboard,
  shotsSchema,
  simpleBoard,
  storyboardSchema,
} from "./shot-sheet.ts";

type Part = Storyboard["parts"][number];
type Shot = Part["shots"][number];

export interface Clip {
  readonly changeAt?: number;
  readonly cell: string;
  readonly topic: string;
  readonly sources: readonly string[];
  readonly start: number;
  readonly end: number;
  readonly speechEnd: number;
  readonly reveal: number | null;
  readonly scene: Scene;
  readonly routeStops?: readonly number[] | undefined;
}
export interface Timeline {
  readonly duration: number;
  readonly clips: readonly Clip[];
  readonly segments: readonly Segment[];
  readonly narrationStarts: readonly number[];
  readonly chapters: ReturnType<typeof unitChapters>;
}

export function bindNarration(
  cell: ScriptCell,
  script: string,
  facts: readonly Fact[],
  take: Pick<WordsFile, "words" | "duration">,
): Narration {
  const { duration, words } = take;
  if (!Number.isFinite(duration) || duration <= 0 || words.length === 0)
    throw new Error(`bindNarration: ${cell.id} needs timed words and a positive duration`);
  if (
    !script.trim() ||
    !facts.length ||
    facts.some((f) => !f.id || !f.statement.trim()) ||
    new Set(facts.map((f) => f.id)).size !== facts.length
  ) {
    throw new Error(`bindNarration: ${cell.id} needs a script and distinct, nonempty facts`);
  }
  let previous = -1;
  for (const { w, s, e } of words) {
    if (
      !w.trim() ||
      !Number.isFinite(s) ||
      !Number.isFinite(e) ||
      s < 0 ||
      s < previous ||
      s >= duration ||
      e < s ||
      e > duration + 0.05
    ) {
      throw new Error(`bindNarration: ${cell.id} has invalid word timing at ${w}`);
    }
    previous = s;
  }
  const fingerprint = sha256(
    JSON.stringify([
      cell.id,
      cell.term,
      script.trim(),
      facts.map((f) => [f.id, f.statement]),
      words.map((w) => w.w),
    ]),
  );
  return { cell, script: script.trim(), facts, words, duration, fingerprint };
}

function sourceIds(n: Narration, shot: Shot, ref: string) {
  if (!shot.atoms.length && !isTopicLabel(shot.scene, n.cell.term))
    throw new Error(`${ref} needs a source for the displayed claim`);
  const sources = shot.atoms.map((index) => {
    const fact = n.facts[index - 1];
    if (!fact) throw new Error(`${ref} names unknown atom ${index}`);
    return fact.id;
  });
  if (new Set(sources).size !== sources.length) throw new Error(`${ref} repeats an atom`);
  return sources;
}

function clipsFor(n: Narration, sheet: Part, segment: Segment, leadSec: number): Clip[] {
  const speech = segment.start + leadSec;
  return sheet.shots.map((shot, i) => {
    const next = sheet.shots[i + 1];
    const ref = `motion: ${n.cell.id} shot ${i + 1}`;
    if (i === 0 && shot.word !== 1) throw new Error(`${ref} must start at word 1`);
    if (next && next.word <= shot.word) throw new Error(`${ref} needs strict word order`);
    const start = i === 0 ? segment.start : speech + timeAt(n, shot.word);
    const speechEnd = speech + (next ? timeAt(n, next.word) : n.duration);
    if (speechEnd <= start || speechEnd <= speech + timeAt(n, shot.word))
      throw new Error(`${ref} has no audible interval`);
    const sources = sourceIds(n, shot, ref);
    const reveal = revealTime(n, shot, next?.word, speech, speechEnd, ref);
    return {
      cell: n.cell.id,
      topic: n.cell.term,
      sources,
      start,
      end: next ? speechEnd : segment.end,
      speechEnd,
      reveal,
      scene: shot.scene,
      ...changeTime(n, shot, speech, speechEnd, ref),
      ...routeTimes(n, shot, speech, start, speechEnd),
    };
  });
}

export function assembleTimeline(
  narrations: readonly Narration[],
  board: Storyboard,
  clipFps?: number,
): Timeline {
  const durations = new Map(narrations.map((n) => [n.cell.stem, n.duration]));
  const parts = new Map(board.parts.map((p) => [p.id, p]));
  if (
    !narrations.length ||
    durations.size !== narrations.length ||
    new Set(narrations.map((n) => n.cell.id)).size !== narrations.length
  ) {
    throw new Error("assembleTimeline: expected distinct script IDs and file stems");
  }
  if (parts.size !== board.parts.length || parts.size !== narrations.length)
    throw new Error("assembleTimeline: supply exactly one part per script");
  const timing = planSegments(
    narrations.map((n) => n.cell),
    (stem) => durations.get(stem) ?? 0,
    clipFps,
  );
  const clips = narrations.flatMap((n, i) => {
    const p = parts.get(n.cell.id);
    const timed = timing[i];
    if (!p || !timed) throw new Error(`assembleTimeline: missing storyboard part for ${n.cell.id}`);
    if (p.fingerprint !== n.fingerprint)
      throw new Error(
        `assembleTimeline: ${p.id} has changed. Rebuild the storyboard from the current narration.`,
      );
    return clipsFor(n, p, timed.segment, timed.leadSec);
  });
  const segments = timing.map((t) => t.segment);
  const narrationStarts = timing.map((t) => t.segment.start + t.leadSec);
  return {
    clips,
    narrationStarts,
    duration: segments.at(-1)?.end ?? 0,
    segments,
    chapters: unitChapters(segments),
  };
}

export function frameAt(clips: readonly Clip[], seconds: number) {
  let lo = 0;
  let hi = clips.length;
  while (lo < hi) {
    const middle = Math.floor((lo + hi) / 2);
    const clip = clips[middle];
    if (clip && clip.start <= seconds) lo = middle + 1;
    else hi = middle;
  }
  const clip = clips[lo - 1];
  if (!clip || !Number.isFinite(seconds)) throw new Error(`frameAt: no clip at ${seconds} seconds`);
  const span = clip.speechEnd - clip.start;
  const progress = Math.min(1, (seconds - clip.start) / span);
  const context: SceneContext = { topic: clip.topic };
  if (clip.changeAt !== undefined) context.changeSeconds = seconds - clip.changeAt;
  if (clip.scene.kind === "academic")
    context.seconds =
      seconds - (clip.reveal !== null && seconds >= clip.reveal ? clip.reveal : clip.start);
  if (clip.routeStops) context.routeStops = clip.routeStops;
  if (clip.reveal !== null) context.revealAt = (clip.reveal - clip.start) / span;
  return { clip, progress, context };
}
