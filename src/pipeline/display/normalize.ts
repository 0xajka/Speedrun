import { CODE_RULES } from "./code-rules.ts";
import { MATH_RULES } from "./math-rules.ts";
import { NUMBER_RULES } from "./number-rules.ts";
import { entryFor, type LexiconEntry } from "./pronunciation.ts";
import { NoSpokenForm, type SpeechRule } from "./rule.ts";

interface Span {
  readonly displayStart: number;
  readonly displayEnd: number;
  readonly spokenStart: number;
  readonly spokenEnd: number;
}

export interface SpokenText {
  readonly display: string;
  readonly spoken: string;
  readonly spans: readonly Span[];
  readonly problems: readonly string[];
}

const RULES: readonly SpeechRule[] = [...MATH_RULES, ...CODE_RULES, ...NUMBER_RULES];
const RULE_CANDIDATES = [...new Set(RULES.map(({ pattern }) => pattern.flags))].map(
  (flags) =>
    new RegExp(
      RULES.filter(({ pattern }) => pattern.flags === flags)
        .map(({ pattern }) => pattern.source)
        .join("|"),
      flags,
    ),
);
const BRACKETS = new Set(["(", ")", "[", "]", "{", "}"]);
const SPEAKABLE = /[\p{L}\s'’.,;:!?"“”‘\-–—…]/u;
const ABBREVIATION = /(?<![\p{L}\d])[A-Z]{2,}(?![\p{L}\d])/uy;
const WORD_CHAR = /[\p{L}\p{N}]/u;
const LETTER = /\p{L}/u;

interface Cursor {
  readonly display: string;
  spoken: string;
  readonly spans: Span[];
  readonly problems: Set<string>;
  readonly math: Map<string, string>;
}

function record(cursor: Cursor, from: number, to: number, said: string): void {
  const spokenStart = cursor.spoken.length;
  cursor.spoken += said;
  cursor.spans.push({
    displayStart: from,
    displayEnd: to,
    spokenStart,
    spokenEnd: cursor.spoken.length,
  });
}

function shownBefore(display: string, at: number): string {
  let index = at - 1;
  while (index >= 0 && BRACKETS.has(display.charAt(index))) index -= 1;
  return display.charAt(index);
}

function gapBefore(cursor: Cursor, at: number, said: string): boolean {
  if (!WORD_CHAR.test(cursor.spoken.slice(-1)) || !WORD_CHAR.test(said.charAt(0))) return false;
  return !(LETTER.test(shownBefore(cursor.display, at)) && LETTER.test(cursor.display.charAt(at)));
}

function say(cursor: Cursor, from: number, to: number, said: string, span: boolean): void {
  const gap = gapBefore(cursor, from, said);
  if (span || gap) record(cursor, from, to, gap ? ` ${said}` : said);
  else cursor.spoken += said;
}

function matchAt(
  display: string,
  index: number,
): { rule: SpeechRule; match: RegExpExecArray } | null {
  const candidate = RULE_CANDIDATES.some((pattern) => {
    pattern.lastIndex = index;
    return pattern.test(display);
  });
  if (!candidate) return null;
  for (const rule of RULES) {
    rule.pattern.lastIndex = index;
    const match = rule.pattern.exec(display);
    if (match && match.index === index && match[0].length > 0) return { rule, match };
  }
  return null;
}

function speakRule(cursor: Cursor, index: number, found: NonNullable<ReturnType<typeof matchAt>>) {
  const raw = found.match[0];
  try {
    const math = MATH_RULES.includes(found.rule) ? cursor.math : undefined;
    const cached = math?.get(raw);
    const said = cached ?? found.rule.speak(found.match);
    if (cached === undefined) math?.set(raw, said);
    say(cursor, index, index + raw.length, said, said !== raw);
  } catch (error) {
    if (!(error instanceof NoSpokenForm)) throw error;
    cursor.problems.add(`no spoken form for "${raw}" (${error.message})`);
    say(cursor, index, index + raw.length, raw, false);
  }
  return raw.length;
}

function speakAbbreviation(
  cursor: Cursor,
  display: string,
  index: number,
  lexicon: readonly LexiconEntry[],
): number {
  ABBREVIATION.lastIndex = index;
  const token = ABBREVIATION.exec(display)?.[0];
  if (!token) return 0;
  const entry = entryFor(lexicon, token);
  if (!entry) cursor.problems.add(`abbreviation "${token}" has no pronunciation entry`);
  if (entry?.form === "spell") say(cursor, index, index + token.length, [...token].join(" "), true);
  else say(cursor, index, index + token.length, token, false);
  return token.length;
}

function speakCharacter(cursor: Cursor, char: string, index: number): void {
  if (BRACKETS.has(char)) {
    record(cursor, index, index + char.length, "");
    return;
  }
  if (!SPEAKABLE.test(char)) cursor.problems.add(`no spoken form for "${char}"`);
  say(cursor, index, index + char.length, char, false);
}

export function toSpoken(display: string, lexicon: readonly LexiconEntry[] = []): SpokenText {
  const cursor: Cursor = { display, spoken: "", spans: [], problems: new Set(), math: new Map() };
  let index = 0;
  while (index < display.length) {
    const found = matchAt(display, index);
    const width = found
      ? speakRule(cursor, index, found)
      : speakAbbreviation(cursor, display, index, lexicon);
    if (width > 0) {
      index += width;
      continue;
    }
    const char = String.fromCodePoint(display.codePointAt(index) ?? 0);
    speakCharacter(cursor, char, index);
    index += char.length;
  }
  return {
    display,
    spoken: cursor.spoken,
    spans: cursor.spans,
    problems: [...cursor.problems],
  };
}
