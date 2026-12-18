import { labelAlternatives, norm } from "../course/term-variants.ts";
import { phraseMatcher } from "./text.ts";

const classifiers = new Set([
  "analysis",
  "data",
  "density",
  "diffusion",
  "factor",
  "map",
  "migration",
  "model",
  "policy",
  "rate",
  "region",
  "resource",
  "scale",
  "system",
  "theory",
  "zone",
]);

function abbreviated(name: string, peers: string[]): string | undefined {
  const parts = norm(name).split(" ");
  const category = parts.pop()?.replace(/s$/, "");
  if (!category || !classifiers.has(category)) return;
  const candidate = parts.join(" ");
  if (candidate.length < 6) return;
  const stems = parts.map((part) => part.replace(/s?$/, "s?"));
  const pattern = new RegExp(["\\b", stems.join("\\s+"), "\\b"].join(""));
  if (!peers.some((other) => pattern.test(other))) return candidate;
}

export function targetMatchers(
  term: string,
  alternates: readonly string[] = [],
  otherTerms: readonly string[] = [],
): RegExp[] {
  const labels = new Set(labelAlternatives(term).concat(alternates));
  if (otherTerms.length) {
    const primary = norm(term);
    const peers = otherTerms.map(norm).filter((text) => text.length && text !== primary);
    for (const label of Array.from(labels)) {
      const short = abbreviated(label, peers);
      if (short) labels.add(short);
    }
  }
  return Array.from(labels).flatMap((label) => (label.length > 1 ? [phraseMatcher(label)] : []));
}
