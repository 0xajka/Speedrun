import { lowercase } from "@raoh/notation-199x";
import { decode } from "punycode-esm";
import tlds from "tlds" with { type: "json" };
import { destination, numericVerdict, octetVerdict, plausiblePath } from "./address-numbers.ts";
import {
  asciiSkeleton,
  COUNTRY_CODES,
  FIXED_ENDINGS,
  fixedPoint,
  isAscii,
  lookalikeEnding,
} from "./address-text.ts";
import type { Host, Join, Token, Verdict } from "./address-tokens.ts";

const ENDINGS = new Set(FIXED_ENDINGS);

const COUNTRIES = COUNTRY_CODES;

const PREFIXES = new Set(["co", ...FIXED_ENDINGS]);

const REAL = new Set(tlds);

const OPEN_BRACKETS = new Set([..."([{<"]);

export function lower(text: string): string {
  return isAscii(text) ? text.toLowerCase() : lowercase(text);
}

export function skeleton(label: string): string {
  return label.length > 12 ? label : asciiSkeleton(lower(label));
}

const ENDING_SKELETONS = new Set(FIXED_ENDINGS.map(skeleton));

const COUNTRY_SKELETONS = new Set([...COUNTRIES].map(skeleton));

const PREFIX_SKELETONS = new Set([...PREFIXES].map(skeleton));

export const LOCALHOST = skeleton("localhost");

const ENDING_POINTS = new Set(FIXED_ENDINGS.map(fixedPoint));

const determiner = /^(?:a|an|the|each|every|this|that|one|another|single|first|last|polka|\d+)$/;

function punycodeEnding(label: string): boolean {
  if (!/^xn--[a-z0-9-]{1,59}$/i.test(label) || label.endsWith("-")) return false;
  try {
    return ENDING_POINTS.has(fixedPoint(decode(lowercase(label).slice(4))));
  } catch {
    return false;
  }
}

export function decide(
  host: Host,
  before: string,
  rawBefore: string,
  after: string,
  wrapped: boolean,
) {
  const { labels, joins, tail } = host;
  const first = labels[0];
  const last = labels.at(-1);
  if (!first || !last) return;
  const names = labels.map((l) => lower(l.text).replace(/^-+|-+$/g, ""));

  const ending = endingTraits(labels, names, last);
  const { explicit } = ending;

  const www = /^www\d{0,3}$/.test(names[0] ?? "") && labels.length > 1;
  const loose = joins.includes("loose");
  const verdict = hostVerdict(host, names, www, ending, before, rawBefore, after, wrapped);

  const oddPort = /^[)\]}>"'`]*:\d*[OoIl|]/.test(tail);
  if (verdict === "addresses" && (loose || (oddPort && !explicit && !www))) return "ambiguous";
  return verdict;
}

export function spacedJoin(
  text: string,
  bare: string,
  right: Token,
  after: Token | undefined,
): Join | undefined {
  const lead = /^[ \t\n\r\f\v]/.test(bare);
  const trail = /[ \t\n\r\f\v]$/.test(bare);
  if (lead && trail) return "rebuilt";
  const wrapped = text !== bare;
  if (lead) {
    if (wrapped || /^[:/?#]/.test(after?.text ?? "")) return "rebuilt";
    return lookalikeEnding(right.text) ? "loose" : undefined;
  }
  const dot = text.indexOf(".");
  if (Array.from(text.slice(0, dot)).some((c) => OPEN_BRACKETS.has(c))) return "rebuilt";
  return wrapped || lookalikeEnding(right.text) ? "loose" : undefined;
}

function singleLabel(host: Host, name: string, before: string): Verdict | undefined {
  const { tail } = host;
  if (!tail || host.fused) return;

  if (/^:\d{1,5}\b/.test(tail.replace(/^[)\]}>"'`]+/, "")) && Array.from(name).length > 1)
    return "addresses";
  if (skeleton(name) === LOCALHOST || destination.test(before)) return "addresses";
  if (tail.startsWith(":")) return;
  if (tail.startsWith("/")) {
    if (!plausiblePath(name, tail)) return;
  }
  return "ambiguous";
}

function domainVerdict(
  host: Host,
  names: string[],
  before: string,
  ending: Ending,
): Verdict | undefined {
  const { joins, tail, labels } = host;
  const { explicit, digitLookalike, lookalike, lastName } = ending;
  const last = labels.at(-1);
  if (
    joins.length === 1 &&
    joins[0] === "word" &&
    !destination.test(before) &&
    !/\bsource:\s*$/.test(before)
  ) {
    return wordVerdict(names[0] ?? "", ending);
  }
  if (explicit || digitLookalike) return "addresses";
  if (lookalike) return "ambiguous";
  if (labels.some((l) => /^xn--/i.test(l.text)))
    return punycodeEnding(last?.text ?? "") ? "addresses" : "ambiguous";
  if (tail) {
    return domainPath(lastName, before, tail);
  }
  if (REAL.has(lastName) || joins.some((j) => j !== "dot")) return "ambiguous";
  return;
}

function endingTraits(labels: Token[], names: string[], last: Token) {
  const lastName = names.at(-1) ?? "";
  const prior = names.at(-2);
  const explicit =
    ENDINGS.has(lastName) ||
    (COUNTRIES.has(lastName) && prior !== undefined && PREFIXES.has(prior));
  const lookalikeLabels = [last, labels.at(-2)].filter((l): l is Token => l !== undefined);
  const lookalike =
    !explicit &&
    (ENDING_SKELETONS.has(skeleton(last.text)) ||
      (COUNTRY_SKELETONS.has(skeleton(last.text)) &&
        prior !== undefined &&
        PREFIX_SKELETONS.has(skeleton(labels.at(-2)?.text ?? ""))));
  const digitLookalike =
    lookalike && lookalikeLabels.some((l) => /[a-z]/i.test(l.text) && /[01]/.test(l.text));
  return { lastName, explicit, lookalike, digitLookalike };
}

type Ending = ReturnType<typeof endingTraits>;

function hostVerdict(
  host: Host,
  names: string[],
  www: boolean,
  ending: Ending,
  before: string,
  rawBefore: string,
  after: string,
  wrapped: boolean,
): Verdict | undefined {
  const { joins, labels, tail } = host;

  if (joins.length && joins.every((j) => j === "math")) return mathVerdict(ending, www, tail);

  if (www) return "addresses";
  const hostName = names.join(".");
  if (/^(?:0x[\da-f]+|\d+)(?:\.(?:0x[\da-f]+|\d+))*$/i.test(hostName)) {
    return numericVerdict(host, hostName, before, rawBefore, after, wrapped);
  }
  if (labels.length === 2 && /^\d+$/.test(names[0] ?? "") && /^\d/.test(names[1] ?? ""))
    return tail && destination.test(before) ? "addresses" : undefined;
  const octets = octetVerdict(labels, names);
  if (octets) return octets;

  if (labels.length === 1) {
    return singleLabel(host, names[0] ?? "", before);
  }
  return domainVerdict(host, names, before, ending);
}

function domainPath(lastName: string, before: string, tail: string): Verdict {
  if (
    !REAL.has(lastName) &&
    !destination.test(before) &&
    /^\/(?:\d+(?:[.,!?)]|$)|\w+\.\w+)/.test(tail)
  )
    return "ambiguous";
  return "addresses";
}

function mathVerdict(
  { explicit, lookalike }: Ending,
  www: boolean,
  tail: string,
): Verdict | undefined {
  return explicit || lookalike || www || tail.startsWith(":") ? "ambiguous" : undefined;
}
function wordVerdict(name: string, ending: Ending): Verdict | undefined {
  const { lastName, explicit, lookalike } = ending;
  if (determiner.test(name) && !REAL.has(lastName) && !explicit && !lookalike) return;
  return "ambiguous";
}
