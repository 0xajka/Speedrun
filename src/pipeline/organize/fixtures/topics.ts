import type { AtomKind, OrganizeAtom, PlacedTopic } from "../types.ts";

export function atom(id: string, statement: string, kind: AtomKind = "fact"): OrganizeAtom {
  return { id, statement, kind, notation: false };
}

export function topic(
  id: string,
  name: string,
  rank: number,
  facts: readonly string[],
  extra: Partial<PlacedTopic> = {},
): PlacedTopic {
  return {
    id,
    name,
    learnerCan: `explain ${name.toLowerCase()}`,
    type: "concept",
    otherNames: [],
    sourceRank: rank,
    atoms: [
      atom(`${id}-def`, `${name} is the thing this topic defines.`, "definition"),
      ...facts.map((fact, index) => atom(`${id}-${index}`, fact)),
    ],
    made: "kept",
    from: [id],
    ...extra,
  };
}
