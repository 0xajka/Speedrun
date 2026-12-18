import { estimateReadingGrade } from "./flesch-kincaid.ts";
import { labelExpression } from "./term-boundary.ts";

function substitute(text: string, label: string): string {
  const spans = labelExpression(label, true);
  return text.replace(spans, (surface: string, start: number) => {
    const prefix = text.slice(0, start).replace(/["'“‘([\s]+$/u, "");
    const capital = /^[A-Z]/.test(surface) || !prefix || /[?.!]$/.test(prefix);
    return capital ? "Term" : "term";
  });
}

export function maskTerms(input: string, labels: readonly string[]): string {
  const unique = new Set(labels.map((label) => label.trim()).filter((label) => label.length > 0));
  return Array.from(unique)
    .sort((left, right) => right.length - left.length)
    .reduce(substitute, input);
}

const definition = "(?:describes|refers? to|means)";
const token = "[a-z][a-z-]*";
const label = `(${token}(?:\\s+${token}){0,3})`;
const delimiters = /["'“”‘’*]/.source;
const edge = "[A-Za-z]";
const quoted = `(${edge}[A-Za-z' -]{1,38}${edge})`;
const indicators = [
  new RegExp(`${delimiters}${quoted}${delimiters}\\s*,?\\s*(?:are|is|${definition})\\b`, "g"),
  new RegExp(`(?:we call(?:\\s+(?:this|it))?|the term|called|known as)\\s+${label}`, "gi"),
  new RegExp(`\\b${label},?\\s+(?:that|which)\\s+${definition}\\b`, "gi"),
];

export function introducedLabels(input: string): string[] {
  const matches = indicators.flatMap((rule) =>
    Array.from(input.matchAll(rule), (match) => match[1]?.trim() ?? ""),
  );
  return Array.from(new Set(matches.filter((term) => term.length > 2)));
}

export function narrationGrade(text: string, supplied: readonly string[]): number {
  const unique = new Map<string, string>();
  for (const label of [...supplied, ...introducedLabels(text)]) {
    const value = label.trim();
    const key = value.toLowerCase();
    if (key && !unique.has(key)) unique.set(key, value);
  }
  return estimateReadingGrade(maskTerms(text, Array.from(unique.values())));
}
