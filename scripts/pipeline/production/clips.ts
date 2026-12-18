import {
  compileStoryboard,
  type MotionPlan,
} from "../../../src/pipeline/video/motion/storyboard.ts";
import type { Narration } from "../../../src/pipeline/video/motion/timeline.ts";
import type { lessonIndex } from "./lesson-index.ts";

type Clip = Pick<Narration["cell"], "id" | "term" | "lesson" | "kind"> & { src: string } & (
    | { captions: string; seconds: number; offset: number }
    | { captions?: never; seconds?: never; offset?: never }
  );

const THINK_SECONDS = 3;
const MAX_CLIP_SECONDS = 35;

export function planPlayback(
  takes: readonly Narration[],
  raw: unknown,
  title: string,
  separate = false,
) {
  const plan = compileStoryboard(takes, raw, THINK_SECONDS, separate);
  const parts = new Map(plan.board.parts.map((part) => [part.id, part]));
  const videos: { stem: string; title: string; plan: MotionPlan }[] = [];
  if (!separate) videos.push({ stem: "lesson", title, plan });
  const clips = takes.map((take, i): Clip => {
    const { cell } = take;
    const segment = plan.timeline.segments[i];
    if (!segment) throw new Error("Missing video segment");
    const { start, end } = segment;
    const identity = { id: cell.id, term: cell.term, lesson: cell.lesson, kind: cell.kind };
    if (!separate) return { ...identity, src: `lesson.mp4#t=${start},${end}` };
    const stem = `clip-${String(i + 1).padStart(2, "0")}`;
    const board = { format: plan.board.format, parts: [parts.get(cell.id)] };
    const single = compileStoryboard([take], board, THINK_SECONDS, true);
    const { seconds } = single.report;
    if (seconds > MAX_CLIP_SECONDS)
      throw new Error(
        `${cell.term} runs ${seconds.toFixed(2)} seconds. Shorten or split this script before rendering (limit ${MAX_CLIP_SECONDS} seconds).`,
      );
    videos.push({ stem, title: segment.title, plan: single });
    return { ...identity, src: `${stem}.mp4`, captions: `${stem}.vtt`, seconds, offset: start };
  });
  const index = {
    ...(separate && { playlist: clips.map((clip) => clip.id) }),
    topics: clips.filter((clip) => clip.kind === "topic"),
    introductions: clips.filter((clip) => clip.kind === "recap"),
  };
  return { plan, videos, clips, index };
}

export function playbackIndex(index: ReturnType<typeof lessonIndex>, clips: readonly Clip[]) {
  const parts = index.parts.map((part, i) => {
    const clip = clips[i];
    if (clip?.id !== part.id) throw new Error(`Missing video for ${part.id}`);
    if (clip.offset === undefined) return { ...part, media: undefined };
    return { ...part, media: { src: clip.src, offset: clip.offset, seconds: clip.seconds } };
  });
  return { ...index, parts };
}
