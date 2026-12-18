import type { ATOM_KINDS } from "../../../contracts/course/kinds.ts";
import { findWebAddresses } from "../gates/output-screen.ts";
import type { LibraryPassage } from "./library.ts";
import { checkNotation, type Notation, type NotationRecord } from "./notation/notation.ts";
import { matchQuote } from "./quote.ts";

interface StatementCheck {
  readonly name: string;
  readonly refuses: (statement: string) => boolean;
}

const SENTENCE_BREAK = /([\p{L}\p{N}]+)[.!?]["')\]]*\s+["'(]?\p{Lu}/gu;
const ABBREVIATION_LETTERS = 3;

export function sentenceCount(statement: string): number {
  const breaks = [...statement.trim().matchAll(SENTENCE_BREAK)].filter((match) => {
    const word = match[1] ?? "";
    return /\p{N}$/u.test(word) || word.length > ABBREVIATION_LETTERS;
  });
  return breaks.length + 1;
}

const STATEMENT_CHECKS: readonly StatementCheck[] = [
  { name: "one sentence", refuses: (statement) => sentenceCount(statement) !== 1 },
  { name: "no web address", refuses: (statement) => findWebAddresses(statement).length > 0 },
];

export const refusedBy = (statement: string): string | null =>
  STATEMENT_CHECKS.find((check) => check.refuses(statement))?.name ?? null;

export interface RawAtom {
  readonly statement: string;
  readonly kind: (typeof ATOM_KINDS)[number];
  readonly quote: string;
  readonly passage: string;
  readonly notation?: NotationRecord | undefined;
}

export type CodeCheck =
  | {
      readonly kind: "pass";
      readonly quote: string;
      readonly passage: LibraryPassage;
      readonly notation: Notation | null;
    }
  | {
      readonly kind: "recopy";
      readonly passage: LibraryPassage;
      readonly notation: Notation | null;
    }
  | { readonly kind: "refuse"; readonly check: string };

export function checkAtom(atom: RawAtom, packet: ReadonlyMap<string, LibraryPassage>): CodeCheck {
  const passage = packet.get(atom.passage);
  if (passage === undefined) return { kind: "refuse", check: "names a passage in its packet" };
  const match = matchQuote(atom.quote, passage.text);
  if (match.kind === "missing") return { kind: "refuse", check: "quote found in its passage" };
  const refused = refusedBy(atom.statement);
  if (refused !== null) return { kind: "refuse", check: refused };
  const notation = atom.notation === undefined ? null : checkNotation(atom.notation, passage.text);
  if (notation?.kind === "refuse") return { kind: "refuse", check: notation.check };
  const kept = notation?.notation ?? null;
  return match.kind === "found"
    ? { kind: "pass", quote: match.quote, passage, notation: kept }
    : { kind: "recopy", passage, notation: kept };
}
