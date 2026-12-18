import { norm } from "../course/term-variants.ts";
import { gateResult } from "./gate-result.ts";
import { phraseRe } from "./text.ts";

export function checkAliasPair(narration: string, aliases: readonly string[]) {
  if (!aliases.length) return null;
  const body = norm(narration);
  const absent: string[] = [];
  for (const label of aliases) if (body.search(phraseRe(label)) < 0) absent.push(label);
  const passed = absent.length === 0;
  return gateResult(
    "dualName",
    passed,
    passed
      ? "All accepted labels are spoken."
      : `Supply the alias at first use: ${absent.join(", ")}.`,
    absent,
  );
}
