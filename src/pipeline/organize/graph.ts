import type { AtomPrerequisite, Need, OrganizeTopic } from "./types.ts";
import { readingOrder } from "./types.ts";

type Link = Pick<Need, "topic" | "needs">;

function dependencies(ids: readonly string[], needs: readonly Link[]) {
  const prerequisites = new Map(ids.map((id) => [id, new Set<string>()]));
  const dependents = new Map(ids.map((id) => [id, new Set<string>()]));
  for (const { topic, needs: required } of needs) {
    if (!prerequisites.has(topic)) continue;
    prerequisites.get(topic)?.add(required);
    dependents.get(required)?.add(topic);
  }
  return { prerequisites, dependents };
}

function finishOrder(edges: ReadonlyMap<string, ReadonlySet<string>>) {
  const finished: string[] = [];
  const seen = new Set<string>();
  const stack: { id: string; targets: Iterator<string> }[] = [];
  const visit = (id: string) => {
    const targets = edges.get(id);
    if (!targets || seen.has(id)) return;
    seen.add(id);
    stack.push({ id, targets: targets.values() });
  };
  for (const start of edges.keys()) {
    visit(start);
    for (let top = stack.at(-1); top; top = stack.at(-1)) {
      const next = top.targets.next();
      if (next.done) {
        finished.push(top.id);
        stack.pop();
      } else visit(next.value);
    }
  }
  return finished;
}

export function prerequisiteIndex(links: readonly Link[]) {
  const ids = [...new Set(links.flatMap(({ topic, needs }) => [topic, needs]))];
  return dependencies(ids, links).prerequisites;
}

export function prerequisiteDepths(links: readonly AtomPrerequisite[]) {
  const prerequisites = prerequisiteIndex(links.map(({ atom, needs }) => ({ topic: atom, needs })));
  const depths = new Map<string, number>();
  for (const id of finishOrder(prerequisites)) {
    let depth = 0;
    for (const prior of prerequisites.get(id) ?? []) {
      const earlier = depths.get(prior);
      if (earlier === undefined)
        throw new Error(`prerequisiteDepths: prerequisite cycle at atom ${id}`);
      depth = Math.max(depth, earlier + 1);
    }
    depths.set(id, depth);
  }
  return depths;
}

function componentRoots({ prerequisites, dependents }: ReturnType<typeof dependencies>) {
  const roots = new Map<string, string>();
  for (const root of finishOrder(prerequisites).reverse()) {
    if (roots.has(root)) continue;
    const pending = [root];
    for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
      if (roots.has(id)) continue;
      roots.set(id, root);
      for (const next of dependents.get(id) ?? []) pending.push(next);
    }
  }
  return roots;
}

export function loopsOf(ids: readonly string[], needs: readonly Need[]): string[][] {
  const graph = dependencies(ids, needs);
  const roots = componentRoots(graph);
  const groups = new Map<string, string[]>();
  for (const id of ids) {
    const root = roots.get(id) ?? id;
    const group = groups.get(root);
    if (group) group.push(id);
    else groups.set(root, [id]);
  }
  return [...groups]
    .filter(([root, group]) => group.length > 1 || graph.prerequisites.get(root)?.has(root))
    .map(([, group]) => group);
}

function insertByPriority(ready: number[], priority: number) {
  let low = 0;
  let high = ready.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if ((ready[middle] ?? 0) > priority) low = middle + 1;
    else high = middle;
  }
  ready.splice(low, 0, priority);
}

export function orderTopics(topics: readonly OrganizeTopic[], needs: readonly Need[]): string[] {
  const ids = [...topics].sort(readingOrder).map((topic) => topic.id);
  const { prerequisites, dependents } = dependencies(ids, needs);
  const priority = new Map(ids.map((id, rank) => [id, rank]));
  const ready = ids
    .flatMap((id, rank) => (prerequisites.get(id)?.size === 0 ? [rank] : []))
    .reverse();
  const order: string[] = [];
  for (let rank = ready.pop(); rank !== undefined; rank = ready.pop()) {
    const next = ids[rank];
    if (next === undefined) break;
    order.push(next);
    for (const child of dependents.get(next) ?? []) {
      const required = prerequisites.get(child);
      const childRank = priority.get(child);
      if (required?.delete(next) && required.size === 0 && childRank !== undefined) {
        insertByPriority(ready, childRank);
      }
    }
  }
  if (order.length < ids.length) throw new Error("orderTopics: the topics still hold a loop");
  return order;
}

export function laterNeeds(order: readonly string[], needs: readonly Need[]): Need[] {
  const at = new Map(order.map((id, i) => [id, i]));
  return needs.filter((need) => (at.get(need.needs) ?? -1) > (at.get(need.topic) ?? -1));
}
