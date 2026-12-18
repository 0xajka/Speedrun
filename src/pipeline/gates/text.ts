import { norm } from "../course/term-variants.ts";

export function escapeRe(value: string): string {
  const operators = new Set(".*+?^{}()|[]$\\");
  return Array.from(value, (char) => (operators.has(char) ? `\\${char}` : char)).join("");
}

export const countWords = (line: string): number => line.match(/\S+/gu)?.length ?? 0;

function bounded(body: string): RegExp {
  return new RegExp(String.raw`\b${body}\b`);
}

export function phraseRe(label: string): RegExp {
  return bounded(`${escapeRe(norm(label)).replaceAll(" ", "\\s+")}s?`);
}

function inflections(part: string): string {
  const root = part.endsWith("s") ? part.slice(0, -1) : part;
  const startsWithConsonant = (suffix: string) =>
    root.endsWith(suffix) && /[^aeiou]/.test(root.charAt(root.length - suffix.length - 1));
  if (startsWithConsonant("y")) return `${escapeRe(root.slice(0, -1))}(?:ys?|ies)`;
  if (part.endsWith("ies") && startsWithConsonant("ie")) {
    return `${escapeRe(root.slice(0, -2))}(?:ys?|ies)`;
  }
  return `${escapeRe(root)}s?`;
}

const phrases = new Map<string, RegExp>();

export function phraseMatcher(label: string): RegExp {
  const key = norm(label);
  if (!key) return /(?!)/;
  let expression = phrases.get(key);
  if (!expression) {
    expression = bounded(key.split(" ").map(inflections).join("\\s+"));
    phrases.set(key, expression);
  }
  return expression;
}

export function spokenTextOnly(input: string): string {
  const body = input.trim();
  const offset = body.indexOf("<!--");
  return offset >= 0 && body.endsWith("-->") && offset + 7 <= body.length
    ? body.substring(0, offset).trimEnd()
    : body;
}

export function paragraphsOf(input: string): string[] {
  const paragraphs: string[] = [];
  for (const section of spokenTextOnly(input).split(/\n[^\S\n]*\n/)) {
    const body = section.trim();
    if (body) paragraphs.push(body);
  }
  return paragraphs;
}

export const splitOnTerminators = (input: string): string[] => input.split(/(?<=[?!.])\s+/u);

function joins(left: string, right: string): boolean {
  if (/^\d/.test(right)) return /\bNo\.$/.test(left);
  return /^[a-z]/.test(right) && /\b(?:[a-z]\.){2,}$/i.test(left);
}

export function splitSentences(input: string): string[] {
  const pieces = splitOnTerminators(input);
  const sentences: string[] = [];
  let buffer = "";
  for (const piece of pieces) {
    if (buffer && joins(buffer, piece)) {
      buffer += ` ${piece}`;
      continue;
    }
    if (buffer) sentences.push(buffer);
    buffer = piece;
  }
  sentences.push(buffer);
  return sentences;
}

export const firstSentence = (input: string): string =>
  (splitSentences(input).at(0) ?? input).trim();
