import { randomUUID } from "node:crypto";
import type { Metered } from "../atoms/deps.ts";
import type { AtomBrief } from "../atoms/library.ts";
import { askCoherence, askPack, askSoftLinks, askSplit, loopDecider } from "./calls.ts";
import { laterNeeds, orderTopics } from "./graph.ts";
import { breakLoops } from "./loops.ts";
import { inOutlineOrder } from "./outline-order.ts";
import { placePrerequisites } from "./prerequisites.ts";
import { shortLessons } from "./size.ts";
import { hardNeeds } from "./terms.ts";
import {
  kept,
  type OrganizedCourse,
  type OrganizedUnit,
  type OrganizeInput,
  type PlacedTopic,
  readingOrder,
} from "./types.ts";

const SPLIT_FLOOR = 12;

export function splitThreshold(topics: readonly PlacedTopic[]): number {
  const counts = topics.map((topic) => topic.atoms.length).sort((a, b) => a - b);
  const middle = counts[Math.floor(counts.length / 2)] ?? 0;
  return Math.max(SPLIT_FLOOR, middle * 2);
}

async function splitOversized(brief: AtomBrief, topics: readonly PlacedTopic[], meter: Metered) {
  const limit = splitThreshold(topics);
  const log: string[] = [];
  const out: PlacedTopic[] = [];
  for (const topic of topics) {
    if (topic.atoms.length <= limit) {
      out.push(topic);
      continue;
    }
    const parts = await askSplit(brief, topic, meter);
    parts.forEach((part, index) => {
      out.push({
        ...topic,
        id: index === 0 ? topic.id : randomUUID(),
        name: part.name,
        learnerCan: part.learnerCan,
        otherNames: index === 0 ? [topic.name, ...topic.otherNames] : [],
        atoms: part.atoms,
        made: "split",
        from: [topic.id],
      });
    });
    log.push(
      `split ${topic.name} (${topic.atoms.length} facts) into ${parts.map((p) => p.name).join("; ")}`,
    );
  }
  return { topics: out, log };
}

const problemKey = (units: readonly OrganizedUnit[], lesson: number, kind: string) => {
  const topics = units.flatMap((unit) => unit.lessons)[lesson - 1]?.topics ?? [];
  return `${kind}:${topics.join(",")}`;
};

async function packAndReview(brief: AtomBrief, ordered: readonly PlacedTopic[], meter: Metered) {
  const names = new Map(ordered.map((topic) => [topic.id, topic.name]));
  const log: string[] = [];
  let problems: string[] = [];
  let before = Number.POSITIVE_INFINITY;
  for (;;) {
    const units = await askPack(brief, ordered, problems, meter);
    const reviewed = await askCoherence(brief, units, names, meter);
    const found = [...reviewed, ...shortLessons(units, ordered)];
    const keys = new Set(found.map((p) => problemKey(units, p.lesson, p.kind)));
    if (found.length === 0 || keys.size >= before) {
      for (const p of found)
        log.push(`coherence (accepted): lesson ${p.lesson} ${p.kind}: ${p.detail}`);
      return { units, log };
    }
    before = keys.size;
    problems = found.map((p) => `Lesson ${p.lesson}, ${p.kind}: ${p.detail}`);
    log.push(`coherence: ${found.length} problems sent back to packing`);
  }
}

export async function organizeCourse(
  input: OrganizeInput,
  meter: Metered,
): Promise<OrganizedCourse> {
  const start = inOutlineOrder(input.topics, input.brief.objectives).sort(readingOrder).map(kept);
  const split = await splitOversized(input.brief, start, meter);
  const placed = placePrerequisites(split.topics, input.prerequisites);
  const topics = [...placed.topics].sort(readingOrder);
  const hard = hardNeeds(topics);
  const soft = await askSoftLinks(input.brief, topics, [...placed.required, ...hard], meter);
  const graph = await breakLoops(
    { topics, needs: [...hard, ...soft] },
    loopDecider(input.brief, meter),
    placed.required,
  );
  const order = orderTopics(graph.topics, graph.needs);
  const late = laterNeeds(order, graph.needs);
  if (late.length > 0) throw new Error("organizeCourse: a topic comes before a topic it needs");
  const byId = new Map(graph.topics.map((topic) => [topic.id, topic]));
  const ordered = order.flatMap((id) => byId.get(id) ?? []);
  const packed = await packAndReview(input.brief, ordered, meter);
  return {
    topics: ordered,
    needs: graph.needs,
    order,
    units: packed.units,
    log: [...split.log, ...placed.log, ...graph.log, ...packed.log],
  };
}
