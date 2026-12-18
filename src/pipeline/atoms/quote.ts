import { hasVisibleEvidence } from "../../../contracts/course/visible-evidence.ts";
import { unicodePattern } from "../unicode-pattern.ts";
export type QuoteMatch =
  | { readonly kind: "found"; readonly quote: string }
  | { readonly kind: "near"; readonly share: number }
  | { readonly kind: "missing"; readonly share: number };

const NEAR_QUOTE_SHARE = 0.8;
const WINDOW_SLACK = 1.25;

const JOINED_LETTERS = new Map([
  ["ﬀ", "ff"],
  ["ﬁ", "fi"],
  ["ﬂ", "fl"],
  ["ﬃ", "ffi"],
  ["ﬄ", "ffl"],
  ["ﬅ", "st"],
  ["ﬆ", "st"],
]);
const SINGLE_QUOTES = /[‘’‚‛′]/u;
const DOUBLE_QUOTES = /[“”„‟″]/u;
const SPACE = /\s/u;
const FORMAT = unicodePattern(/\p{Cf}/u);
const LETTER = unicodePattern(/\p{L}/u);
const pointAt = (text: string, at: number) => {
  const point = text.codePointAt(at);
  return point === undefined ? "" : String.fromCodePoint(point);
};
const LINE_BREAK_HYPHEN = /^-[ \t]*\r?\n\s*/u;

interface Normalized {
  readonly text: string;
  readonly starts: readonly number[];
  readonly ends: readonly number[];
}

function normalizedLetter(letter: string): string {
  if (SINGLE_QUOTES.test(letter)) return "'";
  if (DOUBLE_QUOTES.test(letter)) return '"';
  return JOINED_LETTERS.get(letter) ?? letter;
}

function spaceEnd(raw: string, at: number) {
  let end = at;
  while (end < raw.length && SPACE.test(raw[end] ?? "")) end += 1;
  return end;
}

function normalize(raw: string): Normalized {
  let text = "";
  const starts: number[] = [];
  const ends: number[] = [];
  const push = (piece: string, start: number, end: number) => {
    text += piece;
    for (let index = 0; index < piece.length; index++) {
      starts.push(start);
      ends.push(end);
    }
  };
  let at = 0;
  while (at < raw.length) {
    const letter = pointAt(raw, at);
    const joinedHyphen = LINE_BREAK_HYPHEN.exec(raw.slice(at, at + 64));
    if (joinedHyphen !== null && LETTER.test(pointAt(raw, at + joinedHyphen[0].length))) {
      at += joinedHyphen[0].length;
      continue;
    }
    if (FORMAT.test(letter)) {
      at += letter.length;
      continue;
    }
    if (SPACE.test(letter)) {
      const end = spaceEnd(raw, at);
      if (text.length > 0 && end < raw.length) push(" ", at, end);
      at = end;
      continue;
    }
    push(normalizedLetter(letter), at, at + letter.length);
    at += letter.length;
  }
  return { text, starts, ends };
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function commonRun(quote: readonly string[], window: readonly string[]): number {
  let previous = new Array<number>(window.length + 1).fill(0);
  for (const word of quote) {
    const row = new Array<number>(window.length + 1).fill(0);
    for (let j = 1; j <= window.length; j += 1) {
      row[j] =
        window[j - 1] === word
          ? (previous[j - 1] ?? 0) + 1
          : Math.max(previous[j] ?? 0, row[j - 1] ?? 0);
    }
    previous = row;
  }
  return previous[window.length] ?? 0;
}

function nearShare(quote: string, passage: string): number {
  const wanted = words(quote);
  const haystack = words(passage);
  if (wanted.length === 0) return 0;
  const span = Math.ceil(wanted.length * WINDOW_SLACK);
  let best = 0;
  for (let start = 0; start < Math.max(1, haystack.length - wanted.length + 1); start += 1) {
    best = Math.max(best, commonRun(wanted, haystack.slice(start, start + span)));
    if (best === wanted.length) break;
  }
  return best / wanted.length;
}

export function matchQuote(quote: string, passage: string): QuoteMatch {
  if (!hasVisibleEvidence(quote)) {
    return { kind: "missing", share: 0 };
  }
  const wanted = normalize(quote).text;
  if (wanted.length > 0) {
    const haystack = normalize(passage);
    const at = haystack.text.indexOf(wanted);
    if (at >= 0) {
      const start = haystack.starts[at] ?? 0;
      const end = haystack.ends[at + wanted.length - 1] ?? passage.length;
      return { kind: "found", quote: passage.slice(start, end) };
    }
  }
  const share = nearShare(quote, passage);
  return share >= NEAR_QUOTE_SHARE ? { kind: "near", share } : { kind: "missing", share };
}
