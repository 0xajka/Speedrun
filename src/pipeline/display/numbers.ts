import { toCardinal, toCurrency, toOrdinal } from "n2words/en";

const YEAR_MIN = 1000;
const YEAR_MAX = 2099;
const TWO_THOUSAND = 2000;
const TWO_THOUSAND_TEN = 2010;
const PAIR_SPLIT = 100;
const SINGLE_DIGIT_LIMIT = 10;

export function cardinal(value: string | number): string {
  return toCardinal(typeof value === "string" ? value.replaceAll(",", "") : value);
}

export function ordinal(value: number): string {
  return toOrdinal(value);
}

function pairWords(value: number): string {
  return cardinal(value);
}

export function isYear(value: number): boolean {
  return Number.isInteger(value) && value >= YEAR_MIN && value <= YEAR_MAX;
}

export function year(value: number): string {
  if (value >= TWO_THOUSAND && value < TWO_THOUSAND_TEN) {
    return value === TWO_THOUSAND
      ? "two thousand"
      : `two thousand ${cardinal(value - TWO_THOUSAND)}`;
  }
  const high = Math.floor(value / PAIR_SPLIT);
  const low = value % PAIR_SPLIT;
  if (low === 0) return `${pairWords(high)} hundred`;
  if (low < SINGLE_DIGIT_LIMIT) return `${pairWords(high)} oh ${cardinal(low)}`;
  return `${pairWords(high)} ${pairWords(low)}`;
}

export function decimal(whole: string, fraction: string): string {
  const digits = [...fraction].map((digit) => cardinal(Number(digit))).join(" ");
  return `${cardinal(whole)} point ${digits}`;
}

const FRACTION_NAMES: Readonly<Record<number, readonly [string, string]>> = {
  2: ["half", "halves"],
  4: ["quarter", "quarters"],
};

export function fraction(numerator: number, denominator: number): string {
  const top = cardinal(numerator);
  const named = FRACTION_NAMES[denominator];
  if (named) return `${top} ${numerator === 1 ? named[0] : named[1]}`;
  const bottom = ordinal(denominator);
  return `${top} ${numerator === 1 ? bottom : `${bottom}s`}`;
}

export function money(whole: string, cents: string | undefined): string {
  const amount =
    cents === undefined ? whole.replaceAll(",", "") : `${whole.replaceAll(",", "")}.${cents}`;
  return toCurrency(amount, { currency: "USD" });
}

const ROMAN_VALUES: ReadonlyMap<string, number> = new Map([
  ["I", 1],
  ["V", 5],
  ["X", 10],
  ["L", 50],
  ["C", 100],
  ["D", 500],
  ["M", 1000],
]);
const ROMAN_PATTERN = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;
const ROMAN_MAX_VALUE = 50;

export function romanValue(token: string): number | null {
  if (!ROMAN_PATTERN.test(token) || token.length === 0) return null;
  let total = 0;
  for (let index = 0; index < token.length; index += 1) {
    const here = ROMAN_VALUES.get(token.charAt(index)) ?? 0;
    const next = ROMAN_VALUES.get(token.charAt(index + 1)) ?? 0;
    total += here < next ? -here : here;
  }
  return total > 0 && total <= ROMAN_MAX_VALUE ? total : null;
}
