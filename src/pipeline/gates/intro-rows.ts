import type { TierRow } from "../course/tiers.ts";
import { phraseMatcher, splitOnTerminators, spokenTextOnly } from "./text.ts";

export interface IntroRow extends TierRow {
  names: string[];
}

export function overviewSentences(script: string): string[] {
  return splitOnTerminators(spokenTextOnly(script).replace(/\s+/g, " "))
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

export function namesRow(normText: string, row: IntroRow): boolean {
  return row.names.some((name) => phraseMatcher(name).test(normText));
}
