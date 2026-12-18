import { randomUUID } from "node:crypto";
import { loopsOf, prerequisiteDepths } from "./graph.ts";
import type { AtomPrerequisite, Need, OrganizeAtom, PlacedTopic } from "./types.ts";

function requiredNeeds(topics: readonly PlacedTopic[], links: readonly AtomPrerequisite[]): Need[] {
  const owner = new Map<string, string>();
  for (const topic of topics) {
    for (const atom of topic.atoms) {
      if (owner.has(atom.id)) throw new Error(`requiredNeeds: ambiguous atom ${atom.id}`);
      owner.set(atom.id, topic.id);
    }
  }
  const resolve = (id: string) => {
    const topic = owner.get(id);
    if (topic === undefined) throw new Error(`requiredNeeds: unknown prerequisite atom ${id}`);
    return topic;
  };
  return links.map(({ atom, needs, reason }) => ({
    topic: resolve(atom),
    needs: resolve(needs),
    hard: true,
    reason,
    terms: [],
  }));
}

function splitByDepth(topic: PlacedTopic, depths: ReadonlyMap<string, number>): PlacedTopic[] {
  const first = Math.min(...topic.atoms.map((atom) => depths.get(atom.id) ?? Infinity));
  const groups = new Map<number, OrganizeAtom[]>();
  for (const atom of topic.atoms) {
    const depth = depths.get(atom.id) ?? first;
    const group = groups.get(depth);
    if (group) group.push(atom);
    else groups.set(depth, [atom]);
  }
  if (groups.size === 1) return [topic];
  return [...groups]
    .sort(([a], [b]) => a - b)
    .map(([, atoms], index) => ({
      ...topic,
      id: index === 0 ? topic.id : randomUUID(),
      name: index === 0 ? topic.name : `${topic.name}, part ${index + 1}`,
      otherNames: index === 0 ? topic.otherNames : [],
      atoms,
      made: "split",
    }));
}

export function placePrerequisites(
  topics: readonly PlacedTopic[],
  links: readonly AtomPrerequisite[] = [],
) {
  if (!links.length) return { topics, required: [], log: [] };
  const ids = topics.map((topic) => topic.id);
  if (new Set(ids).size !== ids.length) throw new Error("placePrerequisites: duplicate topic id");
  const required = requiredNeeds(topics, links);
  const cyclicTopics = new Set(loopsOf(ids, required).flat());
  if (!cyclicTopics.size) return { topics, required, log: [] };
  const depths = prerequisiteDepths(links);
  const log: string[] = [];
  const placed = topics.flatMap((topic) => {
    if (!cyclicTopics.has(topic.id)) return [topic];
    const parts = splitByDepth(topic, depths);
    if (parts.length > 1) log.push(`split ${topic.name} into ${parts.length} prerequisite levels`);
    return parts;
  });
  return { topics: placed, required: requiredNeeds(placed, links), log };
}
