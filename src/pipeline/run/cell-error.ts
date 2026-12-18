import type { CostLedger } from "./types.ts";

export class CellFailedError extends Error {
  readonly cost: CostLedger;

  constructor(cause: unknown, cost: CostLedger) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = "CellFailedError";
    this.cost = cost;
  }
}

export function costOfFailure(error: unknown): CostLedger | null {
  return error instanceof CellFailedError ? error.cost : null;
}
