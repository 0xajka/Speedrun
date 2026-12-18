import { type SpokenText, toSpoken } from "../display/normalize.ts";
import { courseLexicon } from "../display/pronunciation.ts";
import { gateResult } from "./gate-result.ts";
import type { GateContext, GateResult } from "./types.ts";

export function spokenOf(ctx: GateContext): SpokenText {
  return toSpoken(ctx.draft.script, courseLexicon(ctx.course.file));
}

export function spokenFormGate(spoken: SpokenText): GateResult {
  const clean = spoken.problems.length === 0;
  return gateResult(
    "spokenForm",
    clean,
    clean ? "every number, symbol and abbreviation has a spoken form" : spoken.problems.join("; "),
    [...spoken.problems],
  );
}
