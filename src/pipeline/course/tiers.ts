export interface TierRow {
  conceptId: string;
  parentConceptId: string | null;
  term: string;
}

export type TierInfo = {
  parentTerm: string | null;
  tier: "leaf" | "singleton" | "category";
};

export type Tier = TierInfo["tier"];

export interface IntroTierSplit<Row extends TierRow> {
  ancestors: Row[];
  below: Row[];
  members: Row[];
}

export function tierOf(
  { conceptId, parentConceptId }: TierRow,
  rows: readonly TierRow[],
): TierInfo {
  if (rows.length === 1) return { parentTerm: null, tier: "singleton" };
  let parentTerm: string | null = null;
  for (const entry of rows) {
    if (entry.parentConceptId === conceptId) return { parentTerm: null, tier: "category" };
    if (parentConceptId && entry.conceptId === parentConceptId) parentTerm ??= entry.term;
  }
  return { parentTerm, tier: "leaf" };
}

export function topLevelRows<Row extends TierRow>(rows: readonly Row[]): Row[] {
  const local = new Set<string>();
  for (const { conceptId } of rows) local.add(conceptId);
  return rows.filter(({ parentConceptId: id }) => !(id && local.has(id)));
}

export function groupByOverviewRole<Row extends TierRow>(
  rows: readonly Row[],
): IntroTierSplit<Row> {
  const branches = new Map<string, Row[]>();
  for (const row of rows) {
    const parent = row.parentConceptId;
    if (parent === null) continue;
    const siblings = branches.get(parent);
    if (siblings) siblings.push(row);
    else branches.set(parent, [row]);
  }
  const ancestors: Row[] = [];
  let members = topLevelRows(rows);
  const visited = new Set<string>();
  for (;;) {
    const [node] = members;
    if (!node || members.length > 1 || visited.has(node.conceptId)) break;
    const next = branches.get(node.conceptId);
    if (!next) break;
    visited.add(node.conceptId);
    ancestors.push(node);
    members = next;
  }
  for (const item of members) visited.add(item.conceptId);
  const below = rows.filter(({ conceptId }) => !visited.has(conceptId));
  return { members, ancestors, below };
}

export function firstSplitDepth(rows: readonly TierRow[]): string[] {
  const { members } = groupByOverviewRole(rows);
  return Array.from(members, (member) => member.term);
}
