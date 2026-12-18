import { labelAlternatives, norm } from "../course/term-variants.ts";
import { gateResult } from "./gate-result.ts";
import { phraseMatcher } from "./text.ts";

type Parent = { term: string | null; alternates: readonly string[]; exempt: boolean };

export function genusGate(text: string, { term, alternates, exempt }: Parent) {
  if (exempt || !term) return null;
  const family = labelAlternatives(term);
  const speech = norm(text);
  for (const label of family.concat(alternates)) {
    if (label && phraseMatcher(label).test(speech)) {
      return gateResult("genus", true, `The definition identifies ${label} as the broader class.`);
    }
  }
  return gateResult(
    "genus",
    false,
    `Place this idea within ${family.at(0) ?? term} when defining it.`,
    family,
  );
}
