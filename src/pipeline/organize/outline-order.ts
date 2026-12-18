import type { Objective } from "../atoms/library.ts";
import { norm } from "../course/term-variants.ts";
import type { OrganizeTopic } from "./types.ts";

const FILLER = new Set(["the", "and", "for", "with", "from", "into", "how", "what", "your", "are"]);
const SHORTEST_WORD = 3;
const MIN_OVERLAP = 0.5;

const wordsOf = (text: string): ReadonlySet<string> =>
  new Set(text.split(" ").filter((word) => word.length >= SHORTEST_WORD && !FILLER.has(word)));

function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  const union = a.size + b.size - shared;
  return union === 0 ? 0 : shared / union;
}

function indexOutline(objectives: readonly Objective[]) {
  const names = objectives.map((objective) => norm(objective.name));
  return { names, words: names.map(wordsOf) };
}

export function outlineSlotOf(
  topic: Pick<OrganizeTopic, "name" | "otherNames">,
  objectives: readonly Objective[] | ReturnType<typeof indexOutline>,
): number | null {
  const outline = "names" in objectives ? objectives : indexOutline(objectives);
  const names = [topic.name, ...topic.otherNames].map(norm);
  const exact = outline.names.findIndex((target) => names.includes(target));
  if (exact >= 0) return exact;
  const words = names.map(wordsOf);
  let best = 0;
  let winner: number | null = null;
  for (const [index, target] of outline.words.entries()) {
    const score = Math.max(...words.map((name) => overlap(name, target)));
    if (score > best) {
      best = score;
      winner = index;
    } else if (score === best) winner = null;
  }
  return best >= MIN_OVERLAP ? winner : null;
}

export function inOutlineOrder<T extends OrganizeTopic>(
  topics: readonly T[],
  objectives: readonly Objective[],
): T[] {
  const outline = indexOutline(objectives);
  return topics.map((topic) => {
    const slot = outlineSlotOf(topic, outline);
    return slot === null ? topic : { ...topic, outlineRank: slot };
  });
}
