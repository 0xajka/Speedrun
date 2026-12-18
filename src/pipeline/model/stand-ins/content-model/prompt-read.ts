const FENCED = /^<(untrusted-[0-9a-f]{24})>\n([\s\S]*?)\n<\/\1>$/gm;

export interface Fenced {
  readonly at: number;
  readonly end: number;
  readonly text: string;
}

export function fencedBlocks(text: string): Fenced[] {
  return [...text.matchAll(FENCED)].map((match) => ({
    at: match.index,
    end: match.index + match[0].length,
    text: match[2] ?? "",
  }));
}

function labelAt(text: string, label: string): number {
  const blocks = fencedBlocks(text);
  for (let at = text.indexOf(label); at >= 0; at = text.indexOf(label, at + 1)) {
    if (!blocks.some((block) => block.at <= at && at < block.end)) return at;
  }
  return -1;
}

export function fencedAfter(text: string, label: string): string {
  const start = labelAt(text, label);
  if (start < 0) throw new Error(`contentModel: the prompt has no "${label}"`);
  const block = fencedBlocks(text).find((fenced) => fenced.at > start);
  if (block === undefined) throw new Error(`contentModel: no fenced text after "${label}"`);
  return block.text;
}

export function between(text: string, from: string, to?: string): string {
  const start = labelAt(text, from);
  if (start < 0) throw new Error(`contentModel: the prompt has no "${from}"`);
  const rest = text.slice(start + from.length);
  if (to === undefined) return rest;
  const end = labelAt(rest, to);
  return end < 0 ? rest : rest.slice(0, end);
}

export function labelled(text: string, pattern: RegExp): { label: string; body: string }[] {
  const marks = [...text.matchAll(pattern)].map((match) => ({
    label: match[1] ?? "",
    at: match.index,
    end: match.index + match[0].length,
  }));
  return marks.map((mark, index) => ({
    label: mark.label,
    body: text.slice(mark.end, marks[index + 1]?.at ?? text.length),
  }));
}

export const firstFenced = (text: string): string => fencedBlocks(text)[0]?.text ?? "";

export const sentencesOf = (text: string): string[] =>
  text
    .split("\n")
    .flatMap((line) => line.match(/[^.!?]+[.!?]+/g) ?? [])
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.split(/\s+/).length >= 6);

const OBJECTIVE_LINE = /^([a-z][1-9]\d*)\. ?$/gm;

export function objectivesIn(section: string): { label: string; name: string }[] {
  return labelled(section, OBJECTIVE_LINE).map((entry) => ({
    label: entry.label,
    name: firstFenced(entry.body),
  }));
}
