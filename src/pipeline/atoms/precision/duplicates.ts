import type { Notation } from "../notation/notation.ts";

interface Claim {
  readonly statement: string;
  readonly notation?: Notation | null;
}

function wording(statement: string): string {
  return statement
    .normalize("NFC")
    .trim()
    .replace(/\s+/gu, " ")
    .replace(/[‘’]/gu, "'")
    .replace(/[.!?]$/u, "");
}

export function claimKey({ statement, notation }: Claim): string {
  return JSON.stringify([wording(statement), notation?.format, notation?.language, notation?.text]);
}
const priority = { disputed: 3, kept: 2, fixed: 1, dropped: 0 };

export function distinctVerdicts<T extends Claim & { readonly status: keyof typeof priority }>(
  atoms: readonly T[],
) {
  const heads = new Map<string, T>();
  const repeats: string[] = [];
  for (const atom of atoms) {
    const key = claimKey(atom);
    const previous = heads.get(key);
    if (previous) repeats.push(atom.statement);
    if (!previous || priority[atom.status] > priority[previous.status]) heads.set(key, atom);
  }
  return {
    atoms: [...heads.values()],
    refused: repeats.map((statement) => ({ statement, check: "duplicate after judgment" })),
  };
}
