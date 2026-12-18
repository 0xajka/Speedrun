import type { Narration } from "../../../src/pipeline/video/motion/timeline.ts";
import { planSegments } from "../../../src/pipeline/video/segments.ts";

export function railTimeline(takes: readonly Narration[]) {
  const durations = new Map(takes.map(({ cell, duration }) => [cell.stem, duration]));
  const plan = planSegments(
    takes.map((n) => n.cell),
    (stem) => durations.get(stem) ?? 0,
  );
  if (takes.length !== 3 || durations.size !== 3 || new Set(takes.map((t) => t.cell.id)).size !== 3)
    throw new Error("Rail motion needs the three distinct Distance, Displacement and Recap takes");
  const parts = plan.map(({ segment, leadSec }, i) => {
    const n = takes[i];
    if (!n || n.cell.n !== i + 1 || n.cell.kind !== (i === 2 ? "recap" : "topic"))
      throw new Error("Rail motion needs sequential takes in playback order");
    const offset = segment.start + leadSec;
    return {
      id: n.cell.id,
      kind: n.cell.kind,
      script: n.script,
      start: segment.start,
      end: segment.end,
      words: n.words.map(({ w, s, e }) => ({ w, s: offset + s, e: offset + e })),
    };
  });
  return { format: "rail-motion-v1", parts } as const;
}

type Timeline = ReturnType<typeof railTimeline>;

const breaks = [
  [[5, 11], [16], [20, 25], [30], [35], [40, 45], [50, 57], [63, 69]],
  [[6], [10, 12], [16], [20, 24], [30], [38], [42, 47], [54, 60], [65, 69]],
  [[6, 12], [16, 22], [26, 29], [32, 36], [39, 44], [48, 52], [57, 61], [69]],
];

function cueSheet(part: Timeline["parts"][number], cuts: number[][]) {
  const { words } = part;
  let index = 0;
  const cues = cuts.map((lines) => {
    const first = words[index];
    const text = lines.map((end) => {
      const line = words
        .slice(index, end)
        .map((w) => w.w)
        .join(" ");
      index = end;
      if (!line || line.length > 42) throw new Error(`Rail captions: check line at word ${end}`);
      return line;
    });
    const last = words[index - 1];
    if (!first || !last) throw new Error(`Rail captions: missing words in ${part.id}`);
    const next = words[index];
    const limit = next ? next.s - 0.03 : part.end - 0.12;
    const start = Math.round(1000 * first.s);
    const end = Math.round(1000 * Math.min(limit, Math.max(last.e + 0.17, start / 1000 + 1)));
    if (end <= start) throw new Error(`Rail captions: timing collision in ${part.id}`);
    return { start, end, text };
  });
  if (
    index !== words.length ||
    cues.flatMap((c) => c.text).join(" ") !== part.script.split(/\s+/u).join(" ")
  )
    throw new Error(`Rail captions: script mismatch in ${part.id}`);
  return cues;
}

export function railCaptions(timeline: Timeline) {
  const cues = timeline.parts.flatMap((part, i) => cueSheet(part, breaks[i] ?? []));
  function format(separator: string) {
    const time = (ms: number) => new Date(ms).toISOString().slice(11, 23).replace(".", separator);
    const blocks = cues.map(({ start, end, text }, i) =>
      [String(i + 1), `${time(start)} --> ${time(end)}`, ...text].join("\n"),
    );
    return `${blocks.join("\n\n")}\n`;
  }
  return { srt: format(","), vtt: `WEBVTT\n\n${format(".")}` };
}
