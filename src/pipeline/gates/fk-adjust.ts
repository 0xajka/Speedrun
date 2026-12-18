import { gradeFromRatios } from "./flesch-kincaid.ts";
import { escapeRe } from "./text.ts";

function estimate(token: string) {
  const letters = token.toLowerCase().match(/[a-z]/g)?.join("") ?? "";
  if (letters.length < 4) return Number(letters.length > 0);
  const stem = letters.endsWith("e") ? letters.slice(0, -1) : letters;
  return stem.match(/[aeiouy][aeiouy]?/g)?.length ?? 1;
}

export function heuristicFk(text: string): number {
  let words = 0;
  let syllables = 0;
  for (const token of text.match(/\S+/g) ?? []) {
    const value = estimate(token);
    if (value) words++;
    syllables += value;
  }
  if (!words) return 0;
  const sentences = text.match(/[?!.]+/g)?.length || 1;
  return gradeFromRatios(words / sentences, syllables / words);
}

function substitute(text: string, term: string): string {
  const guard = (char: string) => (/\w/.test(char) ? "\\b" : "");
  const pattern = [guard(term.charAt(0)), escapeRe(term), guard(term.at(-1) ?? "")].join("");
  return text.replace(new RegExp(pattern, "gi"), "go");
}

export function removeLabels(text: string, terms: readonly string[]): string {
  return terms.toSorted((left, right) => right.length - left.length).reduce(substitute, text);
}

export function maskedGrade(grade: number, script: string, lexicon: readonly string[]) {
  const simpler = removeLabels(script, Array.from(new Set(lexicon)));
  const difference = heuristicFk(script) - heuristicFk(simpler);
  const delta = Math.max(0, difference);
  return { adjusted: grade - delta, delta };
}
