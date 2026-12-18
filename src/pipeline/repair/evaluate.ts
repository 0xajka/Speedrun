import type { GateResult } from "../gates/types.ts";
import type { Checker } from "../judges/company.ts";
import type { CellPorts, Take } from "./types.ts";

interface Judged {
  gates: GateResult[];
  blocking: GateResult[];
  paidSkipped: boolean;
}

export type Evaluation =
  | (Judged & { done: true; checkedBy: Checker })
  | (Judged & { done: false; checkedBy: Checker | null });

type EvaluatePorts = Pick<
  CellPorts,
  "deterministicGates" | "paidGates" | "isBlocking" | "coverage"
>;

function blockingOf(ports: Pick<CellPorts, "isBlocking">, gates: GateResult[]): GateResult[] {
  return gates.filter((g) => !g.pass && ports.isBlocking(g));
}

const TRUNCATION_GATE = "marker";

const truncated = (gates: GateResult[]) => gates.some((g) => g.gate === TRUNCATION_GATE && !g.pass);

export async function evaluateTake(
  ports: EvaluatePorts,
  take: Take,
  checkerModel: string,
): Promise<Evaluation> {
  const deterministic = ports.deterministicGates(take.draft);
  if (truncated(deterministic)) {
    return {
      gates: deterministic,
      blocking: blockingOf(ports, deterministic),
      done: false,
      paidSkipped: true,
      checkedBy: null,
    };
  }
  const coverage = await ports.coverage?.(take.draft);
  if (coverage && !coverage.pass) {
    return {
      gates: [coverage],
      blocking: [coverage],
      done: false,
      paidSkipped: false,
      checkedBy: null,
    };
  }
  const paid = await ports.paidGates(take.draft, {
    writer: take.madeBy,
    checkerModel,
  });
  const gates = coverage ? [coverage, ...paid.gates] : [...deterministic, ...paid.gates];
  const blocking = blockingOf(ports, gates);
  const judged = { gates, blocking, paidSkipped: false, checkedBy: paid.checkedBy };
  return blocking.length === 0 ? { ...judged, done: true } : { ...judged, done: false };
}
