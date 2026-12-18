import type { Evaluation } from "./evaluate.ts";
import type { CellPorts, HistoryRow, Take } from "./types.ts";

export interface Ladder {
  readonly ports: CellPorts;
  take: Take;
  evaluation: Evaluation;
  rounds: number;
  regens: number;
  refused: string | null;
  atCeiling: boolean;
  handedBack: boolean;
  readonly history: HistoryRow[];
}

export type Judged = ReturnType<typeof judged>;

export type RepairStep = (ladder: Ladder) => Promise<void>;

export async function repairStep(ladder: Ladder, step: RepairStep): Promise<boolean> {
  const { ports } = ladder;
  if (ports.mayRepair && !(await ports.mayRepair())) {
    ladder.atCeiling = true;
    return false;
  }
  try {
    await step(ladder);
  } finally {
    await ports.repaired?.();
  }
  return !ladder.evaluation.done;
}

export function judged(take: Take, evaluation: Evaluation) {
  return {
    allPass: evaluation.done,
    gates: evaluation.gates,
    script: take.draft.script,
    wordCount: take.draft.wordCount,
    madeBy: take.madeBy,
    checkedBy: evaluation.checkedBy,
    ...(evaluation.paidSkipped ? { paidSkipped: true as const } : {}),
  };
}
