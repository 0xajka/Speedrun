import type { CellKind } from "../course/types.ts";
import type { GateResult } from "./types.ts";

export const SCRIPT_JUDGE_POLICY = {
  accuracy: "research",
  workingMemory: "split",
  elements: "retype",
  upcomingTopics: "ordering",
  upcomingAlias: "ordering",
  exampleFit: null,
} as const;

export type ScriptJudgeGate = keyof typeof SCRIPT_JUDGE_POLICY;
export function isScriptJudge(gate: string): gate is ScriptJudgeGate {
  return Object.hasOwn(SCRIPT_JUDGE_POLICY, gate);
}

const NONBLOCKING_REVIEWS: ReadonlySet<string> = new Set([
  "exampleCount",
  "caseRepeatsName",
  "introOtherLessonTerms",
]);

const HOUSE_GATE_PREFIX = "house";
export function isSuggestion(gate: string, _kind: CellKind): boolean {
  if (isScriptJudge(gate)) return SCRIPT_JUDGE_POLICY[gate] === null;
  return NONBLOCKING_REVIEWS.has(gate) || gate.startsWith(HOUSE_GATE_PREFIX);
}

export function blockingFails(gates: readonly GateResult[], kind: CellKind): GateResult[] {
  return gates.filter((gate) => !gate.pass && !isSuggestion(gate.gate, kind));
}
