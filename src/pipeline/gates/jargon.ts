import { gateResult } from "./gate-result.ts";
import { splitOnTerminators } from "./text.ts";

export function checkDenseTerms(narration: string) {
  const internal = [
    /\bLESSONs?\b/,
    /\b(?:chapter|chapters)\b/i,
    /\bthis unit\b/i,
    /\bcurriculum\b/i,
  ];

  const excerpts = splitOnTerminators(narration).flatMap((line) =>
    internal.flatMap((cue) => {
      const hit = line.match(cue);
      return hit ? [`“${hit[0]}” in ${line.trim().substring(0, 80)}`] : [];
    }),
  );
  const valid = excerpts.length === 0;
  return gateResult(
    "jargon",
    valid,
    valid
      ? "No course labels in narration."
      : "Remove references to the course structure from the spoken text.",
    excerpts.slice(0, 4),
  );
}
