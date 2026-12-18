import { storedScreen } from "./finals.ts";
import type { StoredCell } from "./types.ts";

interface ResumeFlags {
  force: boolean;
  skipEscalated: boolean;
  rerunStale: boolean;
}

type ResumeDecision = { run: true; reason: string } | { run: false; reason: string };

export function decideResume(
  previous: StoredCell | null,
  currentInputsHash: string,
  flags: ResumeFlags,
): ResumeDecision {
  if (flags.force) return { run: true, reason: "forced" };
  const final = previous?.final;
  if (!previous || !final) return { run: true, reason: "no final yet" };
  if (final.converged && storedScreen(previous) !== "passed") {
    return { run: true, reason: "converged without a passing output screen; running it again" };
  }
  const keep = final.converged || flags.skipEscalated;
  if (!keep) return { run: true, reason: "escalated before; retrying" };
  const stale = previous.inputsHash !== currentInputsHash;
  if (stale && flags.rerunStale) return { run: true, reason: "inputs changed (--rerun-stale)" };
  const state = final.converged ? "already converged" : "already escalated";
  const note = stale ? "; NOTE its inputs have changed since, pass --rerun-stale to redo it" : "";
  return { run: false, reason: `${state}${note}` };
}
