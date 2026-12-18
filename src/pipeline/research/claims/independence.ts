import { missingQuantities, quoteProblem } from "../../atoms/precision/support.ts";
import { containsQuote } from "./atom-library.ts";

const SHINGLE = 5;
const MIN_SEQUENCE = 20;
const MIN_OVERLAP = 0.8;

function phrases(text: string) {
  const words =
    text
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  if (words.length < MIN_SEQUENCE) return new Set<string>();
  return new Set(words.slice(SHINGLE - 1).map((_, i) => words.slice(i, i + SHINGLE).join(" ")));
}

export function repeatedPassage(text: string, previous: readonly string[]) {
  const parts = phrases(text);
  if (parts.size < MIN_SEQUENCE - SHINGLE + 1) return false;
  return previous.some((other) => {
    const base = phrases(other);
    const size = Math.min(base.size, parts.size);
    if (size < MIN_SEQUENCE - SHINGLE + 1) return false;
    let matches = 0;
    for (const p of parts) if (base.has(p)) matches++;
    return matches / size >= MIN_OVERLAP;
  });
}

export function independenceProblem(
  statement: string,
  text: string,
  quote: string,
  previous: readonly string[],
) {
  if (previous.some((t) => containsQuote(t, quote)))
    return {
      relation: "duplicate",
      reason: "Quoted words already appear in a preceding source.",
    } as const;
  if (repeatedPassage(text, previous))
    return {
      relation: "duplicate",
      reason: "The passage substantially reproduces a preceding source.",
    } as const;
  const gap = quoteProblem(quote, text);
  if (gap)
    return {
      relation: "incomplete",
      reason: `Incomplete quotation. Check that the ${gap}.`,
    } as const;
  const missing = missingQuantities(statement, quote);
  if (missing.length)
    return {
      relation: "incomplete",
      reason: `The supporting quote does not preserve ${missing.join(", ")}.`,
    } as const;
  return null;
}
