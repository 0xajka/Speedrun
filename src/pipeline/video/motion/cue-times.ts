import type { Narration, Storyboard } from "./shot-sheet.ts";

type Shot = Storyboard["parts"][number]["shots"][number];

export function timeAt(n: Narration, index: number) {
  const entry = n.words[index - 1];
  if (!entry) throw new Error(`motion: ${n.cell.id} has no word ${index}`);
  return entry.s;
}

export function revealTime(
  n: Narration,
  shot: Shot,
  next: number | undefined,
  speech: number,
  speechEnd: number,
  ref: string,
) {
  if (!("answer" in shot.scene)) {
    if (shot.reveal !== undefined)
      throw new Error(`${ref} cannot reveal an answer outside retrieval`);
    return null;
  }
  const { reveal } = shot;
  if (
    shot.scene.kind === "diagram" &&
    (!n.practice || reveal !== n.practice.reveal || shot.word > n.practice.cue)
  )
    throw new Error(`${ref} needs a matching retrieval exchange for an answer board`);
  if (
    reveal === undefined ||
    reveal <= shot.word ||
    reveal > n.words.length ||
    (next !== undefined && reveal >= next)
  ) {
    throw new Error(`${ref} needs a later reveal word inside that shot`);
  }
  const at = speech + timeAt(n, reveal);
  if (at <= speech + timeAt(n, shot.word) || at >= speechEnd)
    throw new Error(`${ref} has invalid reveal timing`);
  return at;
}

export function routeTimes(n: Narration, shot: Shot, speech: number, start: number, end: number) {
  if (shot.scene.kind !== "route") return {};
  const routeStops = shot.scene.points.map(({ word }) => {
    const cue = speech + timeAt(n, word);
    if (word < shot.word || cue >= end)
      throw new Error(`motion: ${n.cell.id} route word ${word} outside the shot`);
    return (cue - start) / (end - start);
  });
  if (routeStops.some((v, i) => v <= (routeStops[i - 1] ?? -1)))
    throw new Error(`motion: ${n.cell.id} route needs distinct word timings`);
  return { routeStops };
}

export function changeTime(
  n: Narration,
  shot: Shot,
  speech: number,
  speechEnd: number,
  ref: string,
) {
  if (shot.scene.kind !== "diagram" || !shot.scene.change) return {};
  const { word } = shot.scene.change;
  const changeAt = speech + timeAt(n, word);
  if (word < shot.word || changeAt + 1 > speechEnd + 1e-7)
    throw new Error(`${ref} needs a change cue inside the shot with at least one second remaining`);
  return { changeAt };
}
