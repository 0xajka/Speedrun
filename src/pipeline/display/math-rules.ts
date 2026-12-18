import { spokenMath } from "./math-speech.ts";
import { cardinal } from "./numbers.ts";
import { rule, type SpeechRule } from "./rule.ts";

const SUPERSCRIPTS = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const SUBSCRIPTS = "₀₁₂₃₄₅₆₇₈₉";

const plainDigits = (text: string, from: string) =>
  [...text].map((char) => (from.includes(char) ? String(from.indexOf(char)) : char)).join("");

export function digitsToWords(text: string): string {
  return text.replaceAll(/\d+/g, (digits) => cardinal(digits));
}

function speakInlineMath(latex: string): string {
  return digitsToWords(spokenMath(latex));
}

function elementWords(formula: string): string {
  return [...plainDigits(formula, SUBSCRIPTS).matchAll(/[A-Z][a-z]?|\d+/g)]
    .map((part) => (/\d/.test(part[0]) ? cardinal(part[0]) : part[0]))
    .join(" ");
}

export const MATH_RULES: readonly SpeechRule[] = [
  rule("power", `([A-Za-z])([${SUPERSCRIPTS}]+)`, (m) =>
    speakInlineMath(`${m[1]}^{${plainDigits(m[2] ?? "", SUPERSCRIPTS)}}`),
  ),
  rule("caret-power", String.raw`(?<![\p{L}\d])([A-Za-z])\^(\d+)(?!\d)`, (m) =>
    speakInlineMath(`${m[1]}^{${m[2]}}`),
  ),
  rule(
    "chemical-formula",
    String.raw`(?=(?:[A-Z][a-z]?[${SUBSCRIPTS}]*)*[${SUBSCRIPTS}])(?:[A-Z][a-z]?[${SUBSCRIPTS}]*)+(?![\p{L}])`,
    (m) => elementWords(m[0]),
  ),
];
