import { PROBLEMATIC_SYLLABLES, problematicSingular } from "./syllable-tables.ts";

const alternation = (parts: string[]): string => parts.join("|");

const MONOSYLLABIC_ONE = new RegExp(
  alternation([
    "awe($|d|so)",
    "cia(?:l|$)",
    "tia",
    "cius",
    "cious",
    "[^aeiou]giu",
    "[aeiouy][^aeiouy]ion",
    "iou",
    "sia$",
    "eous$",
    "[oa]gue$",
    ".[^aeiuoycgltdb]{2,}ed$",
    ".ely$",
    "^jua",
    "uai",
    "eau",
    "^busi$",
    `(?:[aeiouy](?:${alternation(["[bcfgklmnprsvwxyz]", "ch", "dg", "g[hn]", "lch", "l[lv]", "mm", "nch", "n[cgn]", "r[bcnsv]", "squ", "s[chkls]", "th"])})ed$)`,
    `(?:[aeiouy](?:${alternation(["[bdfklmnprstvy]", "ch", "g[hn]", "lch", "l[lv]", "mm", "nch", "nn", "r[nsv]", "squ", "s[cklst]", "th"])})es$)`,
  ]),
  "g",
);

const MONOSYLLABIC_TWO = new RegExp(
  `[aeiouy](?:${alternation(["[bcdfgklmnprstvyz]", "ch", "dg", "g[hn]", "l[lv]", "mm", "n[cgns]", "r[cnsv]", "squ", "s[cklst]", "th"])})e$`,
  "g",
);

const DOUBLE_SYLLABIC_ONE = new RegExp(
  `(?:${alternation(["([^aeiouy])\\1l", "[^aeiouy]ie(?:r|s?t)", "[aeiouym]bl", "eo", "ism", "asm", "thm", "dnt", "snt", "uity", "dea", "gean", "oa", "ua", "react?", "orbed", "shred", "eings?", "[aeiouy]sh?e[rs]"])})$`,
  "g",
);

const DOUBLE_SYLLABIC_TWO = new RegExp(
  alternation([
    "creat(?!u)",
    "[^gq]ua[^auieo]",
    "[aeiou]{3}",
    "^(?:ia|mc|coa[dglx].)",
    "^re(app|es|im|us)",
    "(th|d)eist",
  ]),
  "g",
);

const DOUBLE_SYLLABIC_THREE = new RegExp(
  alternation([
    "[^aeiou]y[ae]",
    "[^l]lien",
    "riet",
    "dien",
    "iu",
    "io",
    "ii",
    "uen",
    "[aeilotu]real",
    "real[aeilotu]",
    "iell",
    "eo[^aeiou]",
    "[aeiou]y[aeiou]",
  ]),
  "g",
);

const DOUBLE_SYLLABIC_FOUR = /[^s]ia/;

const SINGLE_AFFIX = new RegExp(
  alternation([
    `^(?:${alternation(["un", "fore", "ware", "none?", "out", "post", "sub", "pre", "pro", "dis", "side", "some"])})`,
    `(?:${alternation(["ly", "less", "some", "ful", "ers?", "ness", "cians?", "ments?", "ettes?", "villes?", "ships?", "sides?", "ports?", "shires?", "[gnst]ion(?:ed|s)?"])})$`,
  ]),
  "g",
);

const DOUBLE_AFFIX = new RegExp(
  alternation([
    `^(?:${alternation(["above", "anti", "ante", "counter", "hyper", "afore", "agri", "infra", "intra", "inter", "over", "semi", "ultra", "under", "extra", "dia", "micro", "mega", "kilo", "pico", "nano", "macro", "somer"])})`,
    "(?:fully|berry|woman|women|edly|union|((?:[bcdfghjklmnpqrstvwxz])|[aeiou])ye?ing)$",
  ]),
  "g",
);

const TRIPLE_AFFIX = /(creations?|ology|ologist|onomy|onomist)$/g;

const SHORT_WORD_LENGTH = 3;
const NON_LETTERS = /[^a-z]/g;
const NON_VOWELS = /[^aeiouy]+/;

function matchCount(value: string, pattern: RegExp): number {
  return value.match(pattern)?.length ?? 0;
}

function countAndRemove(value: string, pattern: RegExp, weight: number): [string, number] {
  let added = 0;
  const rest = value.replace(pattern, () => {
    added += weight;
    return "";
  });
  return [rest, added];
}

function knownCount(word: string): number | undefined {
  if (Object.hasOwn(PROBLEMATIC_SYLLABLES, word)) return PROBLEMATIC_SYLLABLES[word];
  const singular = problematicSingular(word);
  return singular === undefined ? undefined : PROBLEMATIC_SYLLABLES[singular];
}

function wordSyllables(word: string): number {
  if (word.length === 0) return 0;
  if (word.length < SHORT_WORD_LENGTH) return 1;
  const known = knownCount(word);
  if (known !== undefined) return known;
  let count = 0;
  let rest = word;
  for (const [pattern, weight] of [
    [TRIPLE_AFFIX, 3],
    [DOUBLE_AFFIX, 2],
    [SINGLE_AFFIX, 1],
  ] as const) {
    const [remaining, added] = countAndRemove(rest, pattern, weight);
    rest = remaining;
    count += added;
  }
  count += rest.split(NON_VOWELS).filter((part) => part !== "").length;
  count -= matchCount(rest, MONOSYLLABIC_ONE) + matchCount(rest, MONOSYLLABIC_TWO);
  count += matchCount(rest, DOUBLE_SYLLABIC_ONE) + matchCount(rest, DOUBLE_SYLLABIC_TWO);
  count += matchCount(rest, DOUBLE_SYLLABIC_THREE);
  count += DOUBLE_SYLLABIC_FOUR.test(rest) ? 1 : 0;
  return count || 1;
}

function stripDiacritics(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "");
}

export function countSyllables(text: string): number {
  return stripDiacritics(text)
    .toLowerCase()
    .replace(/['’]/g, "")
    .split(/\b/)
    .reduce((sum, piece) => sum + wordSyllables(piece.replace(NON_LETTERS, "")), 0);
}
