import type { CostEvent } from "../cost/cost-event.ts";
import { SpendCapError } from "./errors.ts";

interface Spend {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  usd: number;
}

export interface Ledger extends Spend {
  unpricedCalls: number;
  byModel: Record<string, Spend>;
}

const emptySpend = (): Spend => ({
  calls: 0,
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  usd: 0,
});

export function newLedger(): Ledger {
  return { ...emptySpend(), unpricedCalls: 0, byModel: {} };
}

function addTo(spend: Spend, event: CostEvent): void {
  spend.calls++;
  spend.inputTokens += event.inputTokens;
  spend.outputTokens += event.outputTokens;
  spend.cacheReadTokens += event.cacheReadTokens;
  spend.cacheWriteTokens += event.cacheWriteTokens;
  spend.usd += event.usd ?? 0;
}

export function charge(ledger: Ledger, event: CostEvent): void {
  if (!event.priced) ledger.unpricedCalls++;
  addTo(ledger, event);
  const billedModel = event.answeredModel ?? event.model;
  const perModel = ledger.byModel[billedModel] ?? emptySpend();
  addTo(perModel, event);
  ledger.byModel[billedModel] = perModel;
}

export interface HardCap {
  usd: number;
  onExceeded?: (ledger: Ledger) => void;
}

export function assertUnderCap(ledger: Ledger, cap: HardCap): void {
  if (ledger.usd < cap.usd) return;
  cap.onExceeded?.(ledger);
  throw new SpendCapError(ledger.usd, cap.usd);
}
