import type { Tier } from "../course/tiers.ts";
import { distinctCases, usesCounterexample } from "./example-lanes.ts";
import { gateResult } from "./gate-result.ts";

interface ExampleCountInput {
  declaredCases: readonly string[];
  licensedContrastLabels: readonly string[];
  hasPositiveLane: boolean;
  tier: Tier;
}

export function checkCaseBudget(input: ExampleCountInput) {
  const cases = distinctCases(input.declaredCases);
  let count = 0;
  for (const label of cases) {
    if (!usesCounterexample(label, input.licensedContrastLabels)) count++;
  }
  const required = input.tier === "leaf" && input.hasPositiveLane;
  const valid = count === 1 || (!required && !count);
  return gateResult(
    "exampleCount",
    valid,
    `Identified ${count} positive cases among ${cases.length} labels. ${required ? "One is required." : "Allow up to one."}`,
    cases.slice(0, 4),
  );
}
