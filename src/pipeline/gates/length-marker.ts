import { gateResult } from "./gate-result.ts";

export const lengthGate = (total: number, maximum: number) =>
  gateResult("length", total <= maximum, `${total} words (cap ${maximum})`);

export function markerGate(found: boolean) {
  const status = found
    ? "Complete narration and case list."
    : "Incomplete output. Restore the case list before requesting review.";
  return gateResult("marker", found, status);
}
