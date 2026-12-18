import { gateResult } from "./gate-result.ts";

export function bannedExampleGate(body: string, excluded: readonly string[]) {
  const narration = body.toLowerCase();
  const found: string[] = [];
  for (const entry of excluded) if (narration.indexOf(entry.toLowerCase()) >= 0) found.push(entry);
  const valid = !found.length;
  return gateResult(
    "bannedExample",
    valid,
    valid ? "No restricted examples." : `Replace the restricted material: ${found.join(", ")}.`,
    found,
  );
}
