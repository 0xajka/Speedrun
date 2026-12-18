import { maskedGrade } from "./fk-adjust.ts";
import { gateResult } from "./gate-result.ts";
import { narrationGrade } from "./readability-mask.ts";

interface ReadingLevelInput {
  script: string;
  isIntro: boolean;
  fkMax: number;
  ignoredLabels: readonly string[];
  lexicon: readonly string[];
}

export function checkReadability({
  script,
  isIntro,
  fkMax,
  ignoredLabels,
  lexicon,
}: ReadingLevelInput) {
  const baseline = narrationGrade(script, ignoredLabels);
  const result = maskedGrade(baseline, script, lexicon);
  const acceptable = result.adjusted <= fkMax || (!isIntro && baseline <= fkMax);
  return gateResult(
    "readingLevel",
    acceptable,
    `Reading grade ${baseline}, ${result.adjusted.toFixed(1)} after a glossary allowance of ${result.delta.toFixed(1)}. ${isIntro ? "Overview" : "Topic"} maximum ${fkMax}.`,
  );
}
