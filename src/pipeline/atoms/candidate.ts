import type { ATOM_KINDS } from "../../../contracts/course/kinds.ts";
import type { LibraryPassage } from "./library.ts";
import type { Notation } from "./notation/notation.ts";
import type { TopicType } from "./topics.ts";
export type AtomKind = (typeof ATOM_KINDS)[number];
export interface TopicInput {
  readonly name: string;
  readonly learnerCan: string;
  readonly type: TopicType;
  readonly evidence: readonly string[];
  readonly embedding: readonly number[];
}

export interface Candidate {
  readonly statement: string;
  readonly kind: AtomKind;
  readonly quote: string;
  readonly passage: LibraryPassage;
  readonly notation: Notation | null;
}
