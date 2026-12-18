import { lowercase } from "@raoh/notation-199x";
import { unicodePattern } from "../unicode-pattern.ts";
import { isAscii } from "./address-text.ts";
import type { Host, Token, Verdict } from "./address-tokens.ts";

const letterPath = unicodePattern(/^\/\p{L}/u);

const version = /\b(?:version|release|revision|build|firmware)(?:\s+(?:is|was|number))?[\s:#=]*$/;

export const destination = /\b(?:visit|browse to|go to|download from|connect to|found at)\s*$/;

const destinationWord = /\b(?:visit|browse|go to|download|connect|navigate|open|found at)\b/;

const productName = unicodePattern(/\b\p{Lu}[\p{L}\d-]+\s+$/u);

const units = new Set(
  [
    "hr",
    "lb",
    ..."nanosecond ns microsecond μs millisecond ms second s minute m hour h day d week w month year y".split(
      " ",
    ),
    ..."millimeter mm centimeter cm meter m kilometer km inch foot yard yd mile mi".split(" "),
    ..."acre ac hectare ha milliliter ml liter l gallon gal ounce oz pound stone st".split(" "),
    ..."gram g kilogram kg degree celsius fahrenheit percent".split(" "),
    ..."bit kilobit kb megabit mb gigabit gb terabit tb byte b kilobyte megabyte gigabyte terabyte petabyte pb".split(
      " ",
    ),
    ..."mol n j w v a pa hz kwh kw".split(" "),
  ].map(lowercase),
);

function numeric(
  host: string,
  tail: string,
  before: string,
  context: NumericContext,
): Verdict | undefined {
  const parsed = URL.parse(`http://${host}`);
  if (!parsed) return;
  const count = host.split(".").length;
  if (count === 4) {
    return fourPartNumber(tail, before, context);
  }
  if (count === 3 || /0x/i.test(host))
    return tail || destination.test(before) ? "addresses" : undefined;
  if (tail.startsWith("/") && units.has(lowercase(tail.slice(1).replace(/[.,!?)]*$/, ""))))
    return destination.test(before) ? "ambiguous" : undefined;
  if (count === 1) return integerHost(host, tail, before);
  return numericPath(tail, parsed, before);
}

interface NumericContext {
  wrapped: boolean;
  productRelease: boolean;
}

function fourPartNumber(
  tail: string,
  before: string,
  context: NumericContext,
): Verdict | undefined {
  if (!tail && !context.wrapped && version.test(before) && !destinationWord.test(before.slice(-48)))
    return;
  if (!tail && !destination.test(before) && context.productRelease) return "ambiguous";
  return "addresses";
}

export function numericVerdict(
  host: Host,
  hostName: string,
  before: string,
  rawBefore: string,
  after: string,
  wrapped: boolean,
): Verdict | undefined {
  const { labels, joins, tail } = host;
  const productRelease =
    productName.test(rawBefore) && /^\s+(?:added|introduced|fixed|shipped|supports)\b/.test(after);
  return (
    numeric(hostName, tail, before, { wrapped, productRelease }) ??
    (labels.length > 1 && joins.some((j) => j !== "dot") ? "ambiguous" : undefined)
  );
}

export function octetVerdict(labels: Token[], names: string[]): Verdict | undefined {
  if (labels.length !== 4 || !labels.every((l) => l.text.length <= 3)) return;
  const octets = names.map((n) => n.replace(/[o]/g, "0").replace(/[l|i]/g, "1"));
  if (octets.every((o) => /^\d+$/.test(o)) && URL.parse(`http://${octets.join(".")}`))
    return labels.some((l) => /\d/.test(l.text)) ? "addresses" : "ambiguous";
}

function numericPath(tail: string, parsed: URL, before: string): Verdict | undefined {
  if (!tail) return;
  if (
    !tail.startsWith("/") ||
    parsed.hostname.startsWith("127.") ||
    destination.test(before) ||
    /[/?#]/.test(tail.slice(1))
  )
    return "addresses";
  return letterPath.test(tail) ? "ambiguous" : undefined;
}

export function plausiblePath(name: string, tail: string): boolean {
  if (!isAscii(name)) return false;
  const part = lowercase(tail.slice(1).split(/[/?#]/)[0] ?? "").replace(/[.,!?)]*$/, "");
  if (units.has(name) || units.has(part)) return false;
  if (Array.from(name).length <= 1 || Array.from(part).length <= 1) return false;
  return true;
}
function integerHost(host: string, tail: string, before: string): Verdict | undefined {
  return /^\d{7,10}$/.test(host) && (tail || destination.test(before)) ? "addresses" : undefined;
}
