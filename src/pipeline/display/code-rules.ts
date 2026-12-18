import { cardinal } from "./numbers.ts";
import { rule, type SpeechRule } from "./rule.ts";

const spellChars = (text: string) =>
  [...text].map((char) => (/\d/.test(char) ? cardinal(Number(char)) : char)).join(" ");

const splitWords = (name: string) =>
  name
    .replaceAll(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replaceAll(/[_-]+/g, " ")
    .toLowerCase();

const tagName = (name: string) =>
  name.replaceAll(/\d+/g, (digits) => ` ${cardinal(digits)}`).trim();

const ATTRIBUTES: ReadonlyMap<string, string> = new Map([["href", "h ref"]]);

export const CODE_RULES: readonly SpeechRule[] = [
  rule(
    "html-tag",
    `<(/?)([a-z][a-z0-9]*)>`,
    (m) => `the ${m[1] ? "closing " : ""}${tagName(m[2] ?? "")} tag`,
  ),
  rule(
    "hex-colour",
    String.raw`#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![\p{L}\d])`,
    (m) => `the colour hex ${spellChars(m[1] ?? "")}`,
  ),
  rule("strict-equals", `===`, () => "strictly equals"),
  rule("strict-not-equals", `!==`, () => "strictly does not equal"),
  rule(
    "class-selector",
    String.raw`(?<= )\.([a-z][\w-]*)`,
    (m) => `the class ${splitWords(m[1] ?? "")}`,
  ),
  rule(
    "file-name",
    String.raw`([\w-]+)\.(html|css|js|ts|json|py|md)(?![\p{L}\d])`,
    (m) => `${splitWords(m[1] ?? "")} dot ${spellChars(m[2] ?? "")}`,
  ),
  rule("camel-case", String.raw`[a-z]{2,}(?:[A-Z][a-z0-9]*)+(?![\p{L}\d])`, (m) =>
    splitWords(m[0]),
  ),
  rule("snake-case", String.raw`[a-z]+(?:_[a-z0-9]+)+(?![\p{L}\d])`, (m) => splitWords(m[0])),
  rule(
    "attribute",
    String.raw`(?<![\p{L}\d])(${[...ATTRIBUTES.keys()].join("|")})(?![\p{L}\d])`,
    (m) => ATTRIBUTES.get(m[1] ?? "") ?? m[0],
  ),
];
