import type { AtomBrief } from "../../../atoms/library.ts";
import type { AtomKind, PlacedTopic } from "../../../organize/types.ts";
import type { ClaimIndex } from "../lineage.ts";

export const brief: AtomBrief = {
  goal: "Read a set of dated records",
  goalKind: "skill",
  audience: "Students",
  depth: "working",
  inScope: ["Records"],
  outOfScope: [],
  objectives: [{ label: "dates", name: "Records", unit: "Time" }],
};

export function claim(
  id: string,
  statement: string,
  origin: string,
  kind: AtomKind = "definition",
) {
  return {
    id,
    statement,
    origin,
    kind,
    notation: null,
    status: "kept",
    madeBy: "anthropic",
    checkedBy: "openai",
    quote: statement,
    embedding: [1],
    passageId: "p1",
    sourceDate: null,
    conflictQuote: null,
    conflictPassageId: null,
  } as const;
}

export type Claim = NonNullable<ReturnType<ClaimIndex["get"]>>;

export function placed(id: string, atoms: readonly Claim[]): PlacedTopic {
  return {
    id,
    name: id,
    learnerCan: "Read a date.",
    type: "concept",
    otherNames: [],
    sourceRank: 0,
    made: "split",
    from: ["proposed"],
    atoms: atoms.map(({ id, statement, kind, notation }) => ({
      id,
      statement,
      kind,
      notation: notation !== null,
    })),
  };
}
