import { createHash } from "node:crypto";
import type { CourseFile, KitSayAs } from "../course/types.ts";

export type LexiconEntry = KitSayAs;

const SOURCE_RANK: Readonly<Record<LexiconEntry["source"], number>> = {
  owner: 0,
  report: 1,
  passage: 2,
  model: 3,
};

const WORD_EDGE = "(?<![\\p{L}\\p{N}])";
const WORD_END = "(?![\\p{L}\\p{N}])";
const escapePattern = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");

function wholeWord(entry: LexiconEntry): RegExp {
  return new RegExp(
    `${WORD_EDGE}${escapePattern(entry.text)}${WORD_END}`,
    entry.caseSensitive ? "gu" : "giu",
  );
}

function sayAsOf(course: CourseFile): LexiconEntry[] {
  return course.units
    .flatMap((unit) => unit.lessons)
    .flatMap((lesson) => lesson.topics)
    .flatMap((topic) => topic.kit?.sayAs ?? []);
}

export function courseLexicon(course: CourseFile): LexiconEntry[] {
  const best = new Map<string, LexiconEntry>();
  for (const entry of sayAsOf(course)) {
    const key = entry.text.toLowerCase();
    const held = best.get(key);
    if (!held || SOURCE_RANK[entry.source] < SOURCE_RANK[held.source]) best.set(key, entry);
  }
  return [...best.values()].sort((a, b) => a.text.localeCompare(b.text));
}

export function entryFor(lexicon: readonly LexiconEntry[], word: string): LexiconEntry | null {
  return (
    lexicon.find((entry) =>
      entry.caseSensitive ? entry.text === word : entry.text.toLowerCase() === word.toLowerCase(),
    ) ?? null
  );
}

function entriesUsedIn(
  lexicon: readonly LexiconEntry[],
  spoken: string,
  display: string,
): LexiconEntry[] {
  const differs = spoken !== display;
  return lexicon.filter((entry) => {
    const pattern = wholeWord(entry);
    return pattern.test(display) || (differs && pattern.test(spoken));
  });
}

export function lexiconDigest(
  lexicon: readonly LexiconEntry[],
  spoken: string,
  display = spoken,
): string {
  const used = entriesUsedIn(lexicon, spoken, display).map((entry) => [
    entry.text,
    entry.form,
    entry.say,
    entry.caseSensitive,
  ]);
  return createHash("sha256").update(JSON.stringify(used)).digest("hex").slice(0, 16);
}

export function inlinePronunciations(spoken: string, lexicon: readonly LexiconEntry[]): string {
  return lexicon
    .filter((entry) => entry.form !== "word")
    .toSorted((a, b) => b.text.length - a.text.length)
    .reduce((text, entry) => text.replaceAll(wholeWord(entry), entry.say), spoken);
}

export interface DictionaryItem {
  text: string;
  pronunciation: string;
  caseSensitive: boolean;
}

export function dictionaryItems(lexicon: readonly LexiconEntry[]): DictionaryItem[] {
  return lexicon
    .filter((entry) => entry.form !== "word")
    .map((entry) => ({
      text: entry.text,
      pronunciation: entry.say,
      caseSensitive: entry.caseSensitive,
    }));
}
