import type { GateResult } from "./types.ts";

export function gateResult(
  gate: string,
  pass: boolean,
  detail: string,
  evidence: string[] = [],
): GateResult {
  return { gate, pass, detail, evidence };
}
