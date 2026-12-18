import type { ScriptFormat } from "../config.ts";
import { isScriptJudge, SCRIPT_JUDGE_POLICY } from "../gates/advisory.ts";
import type { GateResult } from "../gates/types.ts";
import { promptText, wrapUntrusted } from "../prompts/untrusted.ts";
import type { Diagnosis } from "./types.ts";

export function failureDossier(
  blocking: readonly GateResult[],
  attempt: number,
  maxRegens?: number,
): string {
  const notes: string[] = [];
  for (const result of blocking) {
    const samples = result.evidence.slice(0, 4);
    const heading = `- ${result.gate}: ${result.detail}`;
    notes.push(samples.length ? [heading, samples.join("; ")].join(" | ") : heading);
  }
  const lines = notes.join("\n");
  return maxRegens === undefined
    ? `PREVIOUS ATTEMPT FAILED (fresh draft ${attempt}). Prior findings:\n${lines}`
    : `PREVIOUS ATTEMPT FAILED (regen ${attempt}/${maxRegens}). Start again with the original assignment. Resolve these blockers in the new draft:\n${lines}`;
}

export function withDossier(user: string, dossier: string | null, format?: ScriptFormat): string {
  if (dossier === null) return user;
  const findings =
    format === "short-video"
      ? dossier
      : promptText`Write a fresh script addressing the following findings:\n${wrapUntrusted("lesson-text", dossier)}`;
  return `${user}\n\n${findings}`;
}

export function standingOverrideFix(override: string): string {
  return `Retain this approved demonstration throughout revision: ${override}`;
}

const isSendBackGate = (gate: string): gate is Diagnosis["gate"] =>
  isScriptJudge(gate) && SCRIPT_JUDGE_POLICY[gate] !== null;

export function diagnose(blocking: readonly GateResult[]): Diagnosis[] {
  const routing: Diagnosis[] = [];
  for (const { gate } of blocking) {
    if (!isSendBackGate(gate)) continue;
    const sendTo = SCRIPT_JUDGE_POLICY[gate];
    routing.push({ gate, sendTo });
  }
  return routing;
}

export function heldOutDetail(
  blocking: readonly GateResult[],
  diagnosis: readonly Diagnosis[],
  refused: string | null,
): string {
  const still = blocking.map((g) => `${g.gate} (${g.detail})`).join("; ");
  const sent = diagnosis.map((d) => `${d.gate} to ${d.sendTo}`).join(", ");
  return [
    `still blocking: ${still}`,
    ...(sent ? [`sent back: ${sent}`] : []),
    ...(refused ? [`other writer: ${refused}`] : []),
  ].join("; ");
}
