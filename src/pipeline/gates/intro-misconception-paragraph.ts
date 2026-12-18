import { norm } from "../course/term-variants.ts";
import { targetMatchers } from "./concept-names.ts";
import { gateResult } from "./gate-result.ts";
import { paragraphsOf, splitSentences } from "./text.ts";
import type { GateResult } from "./types.ts";

export function checkOverviewCorrection(
  script: string,
  includesCorrection: boolean,
  lessonTerms: readonly string[],
): GateResult | null {
  if (!includesCorrection) return null;
  const sections = paragraphsOf(script);
  const closing = sections.pop() ?? "";
  const size = splitSentences(closing).filter((part) => part.length > 0).length;
  const searchable = norm(closing);
  const identified = lessonTerms.some((name) =>
    targetMatchers(name, [], lessonTerms).some((pattern) => pattern.test(searchable)),
  );
  const valid = sections.length > 0 && (size === 1 || size === 2) && identified;
  const message = valid
    ? "The final correction names its subject."
    : `Give the correction a separate closing paragraph of at most two sentences. Found ${size} sentences and ${identified ? "a named" : "no named"} lesson concept.`;
  return gateResult("overviewCorrection", valid, message, [closing.substring(0, 200)]);
}
