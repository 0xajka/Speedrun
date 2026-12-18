import { capitalizeInitial } from "./initial.ts";
import {
  cardinal,
  decimal,
  fraction,
  isYear,
  money,
  ordinal,
  romanValue,
  year,
} from "./numbers.ts";
import { DECIMAL, NoSpokenForm, NUMBER, rule, type SpeechRule } from "./rule.ts";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;
const MONTH = `(${MONTHS.join("|")})`;
const DASH = "[–-]";
const MINUTES_ON_HOUR = "00";
const MAGNITUDES = "million|billion|trillion|thousand";

const UNITS: ReadonlyMap<string, readonly [string, string]> = new Map([
  ["km", ["kilometre", "kilometres"]],
  ["cm", ["centimetre", "centimetres"]],
  ["mm", ["millimetre", "millimetres"]],
  ["kg", ["kilogram", "kilograms"]],
  ["mg", ["milligram", "milligrams"]],
  ["mi", ["mile", "miles"]],
  ["ft", ["foot", "feet"]],
  ["mph", ["mile per hour", "miles per hour"]],
  ["px", ["pixel", "pixels"]],
  ["ms", ["millisecond", "milliseconds"]],
  ["KB", ["kilobyte", "kilobytes"]],
  ["MB", ["megabyte", "megabytes"]],
  ["GB", ["gigabyte", "gigabytes"]],
  ["mL", ["millilitre", "millilitres"]],
  ["°C", ["degree Celsius", "degrees Celsius"]],
  ["°F", ["degree Fahrenheit", "degrees Fahrenheit"]],
]);

const CUE_WORDS = new Set([
  "War",
  "Chapter",
  "Part",
  "Volume",
  "Act",
  "Book",
  "Section",
  "Class",
  "Type",
  "Phase",
  "Stage",
  "Level",
  "Grade",
  "Step",
  "Unit",
]);

const ABBREVIATIONS: ReadonlyMap<string, string> = new Map([
  ["e.g.", "for example"],
  ["i.e.", "that is"],
  ["etc.", "and so on"],
  ["vs.", "versus"],
]);

const SYMBOLS: ReadonlyMap<string, string> = new Map([
  ["+", "plus"],
  ["=", "equals"],
  ["<", "is less than"],
  [">", "is greater than"],
  ["≤", "is less than or equal to"],
  ["≥", "is greater than or equal to"],
  ["≠", "is not equal to"],
  ["≈", "is about"],
  ["±", "plus or minus"],
  ["×", "times"],
  ["÷", "divided by"],
  ["π", "pi"],
  ["→", "yields"],
  ["&", "and"],
  ["°", "degrees"],
  ["−", "minus"],
]);

const group = (match: RegExpExecArray, index: number): string => match[index] ?? "";
const number = (text: string) => cardinal(text.replaceAll(",", ""));
const numberOrDecimal = (text: string): string => {
  const [whole = "", fractional] = text.replaceAll(",", "").split(".");
  return fractional === undefined ? cardinal(whole) : decimal(whole, fractional);
};

function dayOfMonth(text: string): string {
  const day = Number(text);
  if (day < 1 || day > 31) throw new NoSpokenForm(`day ${text}`);
  return ordinal(day);
}

function yearWords(text: string): string {
  const value = Number(text);
  if (!isYear(value)) throw new NoSpokenForm(`year ${text}`);
  return year(value);
}

function unitWords(symbol: string, amount: string): string {
  const names = UNITS.get(symbol);
  if (!names) throw new NoSpokenForm(`unit ${symbol}`);
  return Number(amount.replaceAll(",", "")) === 1 ? names[0] : names[1];
}

function romanWords(token: string, before: string): string {
  const value = romanValue(token);
  const cued = CUE_WORDS.has(before);
  if (value === null || (token.length === 1 && !cued)) return token;
  return cued ? capitalizeInitial(cardinal(value)) : `the ${capitalizeInitial(ordinal(value))}`;
}

export const NUMBER_RULES: readonly SpeechRule[] = [
  rule(
    "day-month-year",
    String.raw`(\d{1,2})(?:st|nd|rd|th)? ${MONTH}(?:,? (\d{4}))?`,
    (m) =>
      `the ${dayOfMonth(group(m, 1))} of ${group(m, 2)}${m[3] ? `, ${yearWords(group(m, 3))}` : ""}`,
  ),
  rule(
    "month-day-year",
    String.raw`${MONTH} (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?(?!\d)`,
    (m) => `${group(m, 1)} ${dayOfMonth(group(m, 2))}${m[3] ? `, ${yearWords(group(m, 3))}` : ""}`,
  ),
  rule(
    "year-range",
    String.raw`(\d{4})${DASH}(\d{4})(?!\d)`,
    (m) => `${yearWords(group(m, 1))} to ${yearWords(group(m, 2))}`,
  ),
  rule(
    "percent-range",
    `(${DECIMAL})${DASH}(${DECIMAL})%`,
    (m) => `${numberOrDecimal(group(m, 1))} to ${numberOrDecimal(group(m, 2))} percent`,
  ),
  rule("time", String.raw`(\d{1,2}):(\d{2})(?!\d)`, (m) =>
    group(m, 2) === MINUTES_ON_HOUR
      ? `${number(group(m, 1))} o'clock`
      : `${number(group(m, 1))} ${number(group(m, 2))}`,
  ),
  rule(
    "money-magnitude",
    String.raw`\$(${DECIMAL}) (${MAGNITUDES})`,
    (m) => `${numberOrDecimal(group(m, 1))} ${group(m, 2)} dollars`,
  ),
  rule("money", String.raw`\$(${NUMBER})(?:\.(\d{2}))?(?!\d)`, (m) => money(group(m, 1), m[2])),
  rule("percent", `(${DECIMAL})%`, (m) => `${numberOrDecimal(group(m, 1))} percent`),
  rule("fraction", String.raw`(?<![\d/])(\d+)/(\d+)(?![\d/])`, (m) =>
    fraction(Number(group(m, 1)), Number(group(m, 2))),
  ),
  rule("ordinal", String.raw`(\d+)(?:st|nd|rd|th)(?![\p{L}\d])`, (m) =>
    ordinal(Number(group(m, 1))),
  ),
  rule(
    "measure",
    String.raw`(${DECIMAL}) ?(${[...UNITS.keys()].join("|")})(?![\p{L}\d])`,
    (m) => `${numberOrDecimal(group(m, 1))} ${unitWords(group(m, 2), group(m, 1))}`,
  ),
  rule("minus-between-spaces", "(?<= )-(?= )", () => "minus"),
  rule("negative", String.raw`(?<![\p{L}\d])[-−](?=\d)`, () => "minus "),
  rule(
    "year-after-cue",
    String.raw`(?<=\b(?:in|by|since|until|from|during|before|after|of|around|circa) )(\d{4})(?!\d|,\d)`,
    (m) => (isYear(Number(m[0])) ? year(Number(m[0])) : cardinal(m[0])),
    "i",
  ),
  rule("decimal", String.raw`(${NUMBER})\.(\d+)`, (m) =>
    decimal(group(m, 1).replaceAll(",", ""), group(m, 2)),
  ),
  rule("number", NUMBER, (m) => number(m[0])),
  rule("roman", String.raw`(?<=\b([A-Z][a-z]+) )([IVXLCDM]+)(?![\p{L}\d])`, (m) =>
    romanWords(group(m, 2), group(m, 1)),
  ),
  ...[...ABBREVIATIONS].map(([written, said]) =>
    rule(`abbreviation-${written}`, written.replaceAll(".", "\\."), () => said),
  ),
  rule("symbol", `[${[...SYMBOLS.keys()].join("")}]`, (m) => SYMBOLS.get(m[0]) ?? m[0]),
];
