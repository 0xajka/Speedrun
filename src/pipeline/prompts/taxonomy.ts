import { topLevelRows } from "../course/tiers.ts";
import type { OrderRow } from "../course/types.ts";

export function hierarchySection(rows: OrderRow[], currentId?: string): string {
  const descendants = new Map<string, OrderRow[]>();
  for (const item of rows) {
    const owner = item.parentConceptId;
    if (!owner) continue;
    const list = descendants.get(owner) ?? [];
    list.push(item);
    descendants.set(owner, list);
  }
  const pending = topLevelRows(rows)
    .reverse()
    .map((node) => ({ node, depth: 0 }));
  const outline: string[] = [];
  const seen = new Set<string>();
  while (pending.length) {
    const next = pending.pop();
    if (!next || seen.has(next.node.conceptId)) continue;
    const {
      node: { conceptId, term },
      depth,
    } = next;
    seen.add(conceptId);
    const marker = conceptId === currentId ? " [target]" : "";
    outline.push(`${"  ".repeat(depth)}- ${term}${marker}`);
    const children = descendants.get(conceptId) ?? [];
    for (const node of children.toReversed()) pending.push({ node, depth: depth + 1 });
  }
  return outline.join("\n");
}
