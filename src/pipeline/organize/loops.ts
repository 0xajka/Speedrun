import { randomUUID } from "node:crypto";
import { loopsOf, prerequisiteIndex } from "./graph.ts";
import { earliestOutline, type Need, type PlacedTopic, readingOrder } from "./types.ts";

export interface LoopChoice {
  readonly action: "merge" | "bridge";
  readonly name: string;
  readonly learnerCan: string;
}

export type DecideLoop = (pair: readonly [PlacedTopic, PlacedTopic]) => Promise<LoopChoice>;

interface Graph {
  readonly topics: readonly PlacedTopic[];
  readonly needs: readonly Need[];
}

const sameLink = (a: Need, b: Need) => a.topic === b.topic && a.needs === b.needs;

function weakest(links: readonly Need[], rank: (id: string) => number): Need | undefined {
  const against = (need: Need) => rank(need.needs) - rank(need.topic);
  return [...links].sort(
    (a, b) =>
      Number(a.hard) - Number(b.hard) ||
      a.terms.length - b.terms.length ||
      against(b) - against(a) ||
      rank(a.topic) - rank(b.topic),
  )[0];
}

function combinedNeeds(needs: readonly Need[], required: readonly Need[] = []): Need[] {
  const kept = new Map<string, Need>();
  const keyOf = (need: Need) => JSON.stringify([need.topic, need.needs]);
  for (const need of required) {
    const key = keyOf(need);
    const first = kept.get(key);
    const reason =
      first && first.reason !== need.reason ? `${first.reason} ${need.reason}` : need.reason;
    kept.set(key, { ...need, reason });
  }
  for (const need of needs) {
    if (need.topic === need.needs) continue;
    const key = keyOf(need);
    const first = kept.get(key);
    if (first === undefined || (need.hard && !first.hard)) kept.set(key, need);
    else if (required.length && need.hard) kept.set(key, { ...first, terms: need.terms });
  }
  return [...kept.values()];
}

function merge(graph: Graph, a: PlacedTopic, b: PlacedTopic, choice: LoopChoice): Graph {
  const names = [a.name, b.name, ...a.otherNames, ...b.otherNames];
  const merged: PlacedTopic = {
    ...a,
    name: choice.name,
    learnerCan: choice.learnerCan,
    otherNames: [...new Set(names)].filter((name) => name !== choice.name),
    sourceRank: Math.min(a.sourceRank, b.sourceRank),
    ...earliestOutline(a, b),
    atoms: [...a.atoms, ...b.atoms],
    made: "merged",
    from: [...new Set([...a.from, ...b.from])],
  };
  const swap = (id: string) => (id === b.id ? a.id : id);
  return {
    topics: graph.topics.filter((t) => t.id !== b.id).map((t) => (t.id === a.id ? merged : t)),
    needs: combinedNeeds(
      graph.needs.map((need) => ({ ...need, topic: swap(need.topic), needs: swap(need.needs) })),
    ),
  };
}

function bridge(graph: Graph, a: PlacedTopic, b: PlacedTopic, choice: LoopChoice): Graph | null {
  const isDefinition = (atom: PlacedTopic["atoms"][number]) => atom.kind === "definition";
  const rest = (topic: PlacedTopic) => topic.atoms.filter((atom) => !isDefinition(atom));
  if (rest(a).length === 0 || rest(b).length === 0) return null;
  const made: PlacedTopic = {
    id: randomUUID(),
    name: choice.name,
    learnerCan: choice.learnerCan,
    type: "concept",
    otherNames: [],
    sourceRank: Math.min(a.sourceRank, b.sourceRank),
    ...earliestOutline(a, b),
    atoms: [...a.atoms, ...b.atoms].filter(isDefinition),
    made: "bridge",
    from: [a.id, b.id],
  };
  const inPair = (need: Need) =>
    (need.topic === a.id && need.needs === b.id) || (need.topic === b.id && need.needs === a.id);
  const terms = (from: PlacedTopic) => graph.needs.filter((n) => n.needs === from.id && inPair(n));
  const link = (topic: PlacedTopic, other: PlacedTopic): Need => ({
    topic: topic.id,
    needs: made.id,
    hard: true,
    reason: `the bridge defines the terms it shares with ${other.name}`,
    terms: terms(other).flatMap((need) => need.terms),
  });
  const shrink = (topic: PlacedTopic): PlacedTopic =>
    topic.id === a.id || topic.id === b.id
      ? { ...topic, atoms: rest(topic), made: topic.made === "kept" ? "trimmed" : topic.made }
      : topic;
  return {
    topics: [...graph.topics.map(shrink), made],
    needs: [...graph.needs.filter((need) => !inPair(need)), link(a, b), link(b, a)],
  };
}

function mutualPair(group: readonly string[], needs: readonly Need[]): [string, string] | null {
  const links = new Map(group.map((id) => [id, new Set<string>()]));
  for (const need of needs) {
    if (need.hard) links.get(need.topic)?.add(need.needs);
  }
  for (const first of group) {
    const mutual = new Set<string>();
    for (const second of links.get(first) ?? []) {
      if (first < second && links.get(second)?.has(first)) mutual.add(second);
    }
    if (!mutual.size) continue;
    const second = group.find((id) => mutual.has(id));
    if (second !== undefined) return [first, second];
  }
  return null;
}

interface Step {
  readonly graph: Graph;
  readonly note: string;
}

async function fixLoop(
  graph: Graph,
  group: readonly string[],
  firstTime: boolean,
  decide: DecideLoop,
  required: ReadonlyMap<string, ReadonlySet<string>>,
): Promise<Step> {
  const ordered = [...graph.topics].sort(readingOrder);
  const rankOf = new Map(ordered.map((topic, index) => [topic.id, index]));
  const rank = (id: string) => rankOf.get(id) ?? 0;
  const byId = new Map(graph.topics.map((topic) => [topic.id, topic]));
  const name = (id: string) => byId.get(id)?.name ?? id;
  const members = new Set(group);
  const inside = graph.needs.filter((n) => members.has(n.topic) && members.has(n.needs));
  const drop = (reason: string, links: readonly Need[]): Step => {
    const link = weakest(links, rank);
    if (link === undefined) throw new Error("breakLoops: a loop has no link to drop");
    return {
      graph: { ...graph, needs: graph.needs.filter((need) => !sameLink(need, link)) },
      note: `dropped link: ${name(link.topic)} needs ${name(link.needs)} (${reason})`,
    };
  };
  if (group.some((id) => required.has(id))) {
    const inferred = inside.filter((link) => !required.get(link.topic)?.has(link.needs));
    if (!inferred.length) throw new Error("breakLoops: unresolvable prerequisite cycle");
    return drop("conflicts with required prerequisites", inferred);
  }
  if (!firstTime) return drop("the same loop came back", inside);
  const soft = inside.filter((need) => !need.hard);
  if (soft.length > 0) return drop("soft link against the source order", soft);
  const pair = mutualPair(group, inside);
  const a = pair && byId.get(pair[0]);
  const b = pair && byId.get(pair[1]);
  if (!a || !b) return drop("no two topics use each other's terms", inside);
  const [first, second] = rank(a.id) <= rank(b.id) ? [a, b] : [b, a];
  const choice = await decide([first, second]);
  const bridged = choice.action === "bridge" ? bridge(graph, first, second, choice) : null;
  return {
    graph: bridged ?? merge(graph, first, second, choice),
    note: `${bridged ? "bridged" : "merged"} ${first.name} and ${second.name} as ${choice.name}`,
  };
}

export async function breakLoops(
  start: Graph,
  decide: DecideLoop,
  required: readonly Need[] = [],
): Promise<Graph & { log: string[] }> {
  const requiredByTopic = prerequisiteIndex(required);
  let graph: Graph = required.length
    ? { ...start, needs: combinedNeeds(start.needs, required) }
    : start;
  const log: string[] = [];
  const seen = new Set<string>();
  for (;;) {
    const ids = [...graph.topics].sort(readingOrder).map((topic) => topic.id);
    const [group] = loopsOf(ids, graph.needs);
    if (group === undefined) return { ...graph, log };
    const key = [...group].sort().join(",");
    const step = await fixLoop(graph, group, !seen.has(key), decide, requiredByTopic);
    seen.add(key);
    graph = step.graph;
    log.push(step.note);
  }
}
