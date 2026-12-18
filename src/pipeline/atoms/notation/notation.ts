import type { z } from "zod";
import {
  language,
  type Notation,
  type notationRecord,
} from "../../../../contracts/course/notation.ts";

export {
  type Notation,
  type NotationRecord,
  notationRecord,
} from "../../../../contracts/course/notation.ts";

import { firstUncopiedLine } from "./copied.ts";
import { latexLines } from "./latex.ts";
import { recompute } from "./recompute.ts";

import { RELATION } from "./tokens.ts";

export const NOTATION_CHECKS = {
  language: "code notation names its language",
  readable: "notation is LaTeX code can read",
  copied: "notation copied from its passage",
  recomputes: "worked lines recompute",
} as const;

type NotationCheck = (typeof NOTATION_CHECKS)[keyof typeof NOTATION_CHECKS];

export type NotationResult =
  | { readonly kind: "pass"; readonly notation: Notation }
  | { readonly kind: "refuse"; readonly check: NotationCheck; readonly detail: string };

const refuse = (check: NotationCheck, detail: string): NotationResult => ({
  kind: "refuse",
  check,
  detail,
});

export function checkNotation(
  record: z.input<typeof notationRecord>,
  passage: string,
): NotationResult {
  if (record.format === "code") {
    const tag = language.safeParse(record.language);
    if (!tag.success) return refuse(NOTATION_CHECKS.language, "unknown or missing code language");
    if (!record.text.trim() || !passage.includes(record.text))
      return refuse(NOTATION_CHECKS.copied, "the code is not in it");
    return { kind: "pass", notation: { format: "code", text: record.text, language: tag.data } };
  }
  const lines = latexLines(record.text);
  if (lines === null || lines.length === 0) {
    return refuse(NOTATION_CHECKS.readable, "a command code does not know");
  }
  const missing = firstUncopiedLine(lines, passage);
  if (missing >= 0) {
    return refuse(NOTATION_CHECKS.copied, `line ${missing + 1} is not in it: ${lines[missing]}`);
  }
  const result = recompute(lines);
  const worked = lines.length > 1 || (lines[0] ?? "").split(RELATION).length > 3;
  if (result.kind === "wrong" || (worked && result.kind === "unreadable")) {
    return refuse(NOTATION_CHECKS.recomputes, result.detail);
  }
  return { kind: "pass", notation: { format: "latex", text: record.text, language: null } };
}
