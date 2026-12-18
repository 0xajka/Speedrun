import { lowercase, normalizeNFC, normalizeNFD, normalizeNFKD } from "@raoh/notation-199x";
import tlds from "tlds" with { type: "json" };
import { unicodePattern } from "../unicode-pattern.ts";
import data from "./address-unicode.json" with { type: "json" };

const confusables: Readonly<Record<string, string>> = data.confusables;

const caseFolding: Readonly<Record<string, string>> = data.caseFolding;

export interface Meter {
  steps: number;
}

export function isAscii(text: string): boolean {
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) >= 128) return false;
  return true;
}

const SEPARATORS = new Set([".", ":", "/", "\\", "@", "?", "#"]);

export const IDNA_DOTS = new Set(["。", "．", "｡"]);

export const MATH_DOTS = new Set(["·", "∙", "⋅"]);

export const CJK_STOPS = new Set([..."。．｡？：・･…‥　"]);

export const ASCII_WRAPPERS = new Set([..."()[]{}<>\"'`"]);

const ASCII_INERT = new Set([...ASCII_WRAPPERS, ..."-_,;!+*=&^~|$"]);

export const INERT = new Set([
  ..."’‘‚‛“”„‟«»‹›「」『』〝〞〟＂＇（）［］｛｝《》〈〉【】〔〕〖〗〘〙〚〛⟨⟩",
  ..."，、；！¡¿،؛؟٫٬‐‑‒–—―−～〜＝＋－＊",
  ..."×÷±∓→←↑↓↔⇒⇐⇔≤≥≠≈≡∝∞∈∉⊂⊆⊃⊇∪∩∧∨¬∑∏∫√∂∆∇°′″§¶©®™",
  ..."€£¥¢₹₽₺₩₪₫₦฿₴₸",
]);

export const CURRENCY = new Set([..."€£¥¢₹₽₺₩₪₫₦฿₴₸"]);

const CJK_SCRIPTS = new Set(["Han", "Hiragana", "Katakana", "Hangul", "Bopomofo"]);

const SCRIPT_NAMES = [
  "Latin",
  "Greek",
  "Cyrillic",
  "Armenian",
  "Hebrew",
  "Arabic",
  "Syriac",
  "Thaana",
  "Devanagari",
  "Bengali",
  "Gurmukhi",
  "Gujarati",
  "Oriya",
  "Tamil",
  "Telugu",
  "Kannada",
  "Malayalam",
  "Sinhala",
  "Thai",
  "Lao",
  "Tibetan",
  "Myanmar",
  "Georgian",
  "Ethiopic",
  "Khmer",
  "Hangul",
  "Hiragana",
  "Katakana",
  "Bopomofo",
  "Han",
];

const MIXABLE = [
  new Set(["Latin", "Han", "Hiragana", "Katakana"]),
  new Set(["Latin", "Han", "Bopomofo"]),
  new Set(["Latin", "Han", "Hangul"]),
];

export const FIXED_ENDINGS = ["com", "org", "net", "edu", "gov", "mil", "int"];

export const COUNTRY_CODES: ReadonlySet<string> = new Set(tlds.filter((s) => /^[a-z]{2}$/.test(s)));

export function asciiSkeleton(label: string): string {
  return label
    .toLowerCase()
    .replace(/m/g, "rn")
    .replace(/[01|i]/g, (c) => (c === "0" ? "o" : "l"));
}

const LOOKALIKE_ENDINGS = new Set([...FIXED_ENDINGS, ...COUNTRY_CODES].map(asciiSkeleton));

export function lookalikeEnding(word: string): boolean {
  return (
    /^[A-Za-z01|]+$/.test(word) &&
    /[01|]/.test(word) &&
    /[A-Za-z]/.test(word) &&
    LOOKALIKE_ENDINGS.has(asciiSkeleton(word))
  );
}

export const IDN_TLDS: ReadonlySet<string> = new Set(tlds.filter((t) => /[^a-z0-9-]/.test(t)));

const runCharacter = unicodePattern(/^[\p{L}\p{N}\p{M}]$/u);

const letterCharacter = unicodePattern(/^\p{L}$/u);

const markCharacters = unicodePattern(/\p{M}/gu);

const markCharacter = unicodePattern(/^\p{M}$/u);

const ignorableCharacter = unicodePattern(/^[\p{M}\p{Default_Ignorable_Code_Point}\p{Cf}]$/u);

const cjkFamily = unicodePattern(
  /^[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Hangul}\p{scx=Bopomofo}]$/u,
);

const scriptPatterns = SCRIPT_NAMES.map(
  (name) => [name, unicodePattern(new RegExp(`^\\p{Script=${name}}$`, "u"))] as const,
);

const asciiTarget = /[A-Za-z0-9.:/\\@?#]/;

function images(text: string): string[] {
  const chars = Array.from(text);
  return [
    normalizeNFKD(text),
    text.replace(markCharacters, ""),
    chars.map((c) => confusables[c] ?? c).join(""),
    chars.map((c) => caseFolding[c] ?? c).join(""),
    lowercase(text),
  ];
}

export function reachable(c: string): ReadonlySet<string> | undefined {
  const seen = new Set([c]);
  const queue = [c];
  for (let i = 0; i < queue.length; i++) {
    for (const next of images(queue[i] ?? "")) {
      if (seen.has(next)) continue;
      if (seen.size >= 48) return undefined;
      seen.add(next);
      queue.push(next);
    }
  }
  return seen;
}

function reaches(c: string, test: (text: string) => boolean): boolean {
  const all = reachable(c);
  if (!all) return true;
  for (const text of all) if (test(text)) return true;
  return false;
}

function separatorIn(text: string): boolean {
  for (const c of text) if (SEPARATORS.has(c) || IDNA_DOTS.has(c)) return true;
  return false;
}

function inTables(c: string): boolean {
  return (
    Object.hasOwn(confusables, c) ||
    Object.hasOwn(caseFolding, c) ||
    normalizeNFKD(c) !== normalizeNFD(c)
  );
}

function scriptOf(c: string): string | undefined {
  for (const [name, pattern] of scriptPatterns) if (pattern.test(c)) return name;
  return undefined;
}

export interface Glyph {
  readonly mark: boolean;
  readonly ignorable: boolean;
  readonly ascii: boolean;
  readonly space: boolean;
  readonly run: boolean;
  readonly letter: boolean;
  readonly plain: boolean;
  readonly script: string | undefined;
  readonly cjk: boolean;
  readonly separatorLike: boolean;
  readonly inert: boolean;
  readonly edge: boolean;
  readonly mathDot: boolean;
}

function describeGlyph(c: string): Glyph {
  const code = c.codePointAt(0) ?? 0;
  if (code < 128) {
    const letter = /^[A-Za-z]$/.test(c);
    return {
      mark: false,
      ignorable: false,
      ascii: true,
      space: /^[ \t\n\r\f\v]$/.test(c),
      run: letter || /^\d$/.test(c),
      letter,
      plain: true,
      script: letter ? "Latin" : undefined,
      cjk: false,
      separatorLike: false,
      inert: ASCII_INERT.has(c),
      edge: false,
      mathDot: false,
    };
  }
  const run = runCharacter.test(c);
  const letter = letterCharacter.test(c);
  const family = cjkFamily.test(c);
  const script = run ? (scriptOf(c) ?? (family ? "Han" : undefined)) : undefined;
  const towardAscii = reaches(c, (text) => asciiTarget.test(text) || separatorIn(text));
  const tables = inTables(c);
  return {
    mark: markCharacter.test(c),
    ignorable: ignorableCharacter.test(c),
    ascii: false,
    space: false,
    run,
    letter,
    plain:
      letter &&
      !tables &&
      !towardAscii &&
      normalizeNFC(c) === c &&
      script !== undefined &&
      script !== "Latin",
    script,
    cjk: letter && family && !towardAscii,
    separatorLike: run && reaches(c, separatorIn),
    inert: INERT.has(c),
    edge: INERT.has(c) && !tables && !towardAscii,
    mathDot: MATH_DOTS.has(c),
  };
}

const basic: (Glyph | undefined)[] = [];

const astral = new Map<string, Glyph>();

export function glyphOf(c: string): Glyph {
  if (c.length === 1) {
    const code = c.charCodeAt(0);
    let glyph = basic[code];
    if (!glyph) {
      glyph = describeGlyph(c);
      basic[code] = glyph;
    }
    return glyph;
  }
  let glyph = astral.get(c);
  if (!glyph) {
    glyph = describeGlyph(c);
    astral.set(c, glyph);
  }
  return glyph;
}

export function sameScript(a: Glyph, b: Glyph): boolean {
  if (CJK_SCRIPTS.has(a.script ?? "") && CJK_SCRIPTS.has(b.script ?? "")) return true;
  return a.script !== undefined && a.script === b.script;
}

export function scriptsMix(scripts: ReadonlySet<string>): boolean {
  if (scripts.size <= 1) return false;
  return !MIXABLE.some((allowed) => [...scripts].every((s) => allowed.has(s)));
}

export function projectAscii(text: string): string {
  let out = "";
  for (const c of text) out += (c.codePointAt(0) ?? 0) < 128 ? c : "\u0000".repeat(c.length);
  return out;
}

export function fixedPoint(text: string): string {
  let current = text;
  for (let i = 0; i < 8; i++) {
    const bare = normalizeNFKD(current).replace(markCharacters, "");
    const mapped = Array.from(bare, (c) => confusables[c] ?? c).join("");
    const next = lowercase(
      Array.from(
        normalizeNFKD(mapped).replace(markCharacters, ""),
        (c) => caseFolding[c] ?? c,
      ).join(""),
    );
    if (next === current) return current;
    current = next;
  }
  return current;
}
