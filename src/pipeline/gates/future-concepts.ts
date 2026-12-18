import { compactLabel, scanVariants } from "../course/term-variants.ts";
import { gateResult } from "./gate-result.ts";
import { labelExpression } from "./term-boundary.ts";
import type { GateResult } from "./types.ts";

export interface FutureConcept {
  conceptId: string;
  term: string;
}

const common = new Set([
  "conservation",
  "culture",
  "deforestation",
  "elevation",
  "fertility",
  "flows",
  "globalization",
  "infrastructure",
  "irrigation",
  "migration",
  "mortality",
  "nation",
  "pattern",
  "place",
  "pollution",
  "range",
  "region",
  "sanitation",
  "site",
  "situation",
  "slavery",
  "sovereignty",
  "space",
  "tariff",
  "terrorism",
  "threshold",
]);

function namedTerms(term: string) {
  return scanVariants(term).filter(
    (alias) => /\s/.test(alias) || (alias.length > 4 && !common.has(alias.toLowerCase())),
  );
}

function exempted(permissions: readonly string[], short: boolean) {
  const omit = new Set<string>();
  for (const label of permissions) {
    const options = short
      ? [label.replace(/\s*\([^)]*\)/g, "").trim(), compactLabel(label)]
      : scanVariants(label);
    for (const name of options) if (name) omit.add(name.toLowerCase());
  }
  return omit;
}

function check(
  scope: "upcomingAlias" | "upcomingTopics",
  text: string,
  entries: readonly FutureConcept[],
  permissions: readonly string[],
) {
  const short = scope === "upcomingAlias";
  const omit = exempted(permissions, short);
  const findings: string[] = [];
  for (const { term, conceptId } of entries) {
    const options = short ? [compactLabel(term)] : namedTerms(term);
    const phrase = options.find(
      (alias) => alias && !omit.has(alias.toLowerCase()) && labelExpression(alias).test(text),
    );
    if (phrase) findings.push(`${short ? phrase : term} (${conceptId})`);
  }
  return gateResult(
    scope,
    !findings.length,
    findings.length
      ? `Check whether these ${short ? "short forms" : "names"} require material scheduled later.`
      : "Vocabulary fits the teaching order.",
    findings,
  );
}

type ScanInputs = [
  script: string,
  future: readonly FutureConcept[],
  allowedAlternatives: readonly string[],
];
export const checkUpcomingTopics = (...args: ScanInputs) => check("upcomingTopics", ...args);
export const checkUpcomingAliases = (...args: ScanInputs) => check("upcomingAlias", ...args);

function unpack(item: string): string {
  const boundary = item.lastIndexOf(" (");
  return boundary < 1 ? item : item.substring(0, boundary);
}

export const futureConceptHitTerms = ({ evidence }: GateResult) => evidence.map(unpack);

export const futureVariantHitTerms = ({ evidence }: GateResult) =>
  evidence.map((value) => unpack(value).replace(/ \[head-stripped.*$/, ""));
