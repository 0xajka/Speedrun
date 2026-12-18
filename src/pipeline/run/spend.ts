import type { CostEvent } from "../cost/cost-event.ts";
import { ceilingFor } from "./ceiling-limit.ts";
import { runTotal } from "./spend-total.ts";
import type { SpendMeter } from "./types.ts";

export function createSpendMeter(): SpendMeter {
  const events: CostEvent[] = [];
  let total = 0;
  let ceilingSpendMicroUsd = 0;
  let limit = Number.POSITIVE_INFINITY;
  let unpriced = 0;
  const listeners = new Set<(usd: number, event: CostEvent) => void>();
  return {
    get atCeiling() {
      return Number.isFinite(limit) && ceilingSpendMicroUsd >= limit;
    },
    begin(estimateUsd, spentMicroUsd) {
      ceilingSpendMicroUsd = spentMicroUsd;
      limit =
        estimateUsd === null
          ? Number.POSITIVE_INFINITY
          : ceilingFor(Math.round(estimateUsd * 1_000_000));
    },
    get usd() {
      return total;
    },
    get unpricedCalls() {
      return unpriced;
    },
    get events() {
      return events;
    },
    record(event) {
      if (event.usd !== null && (!Number.isFinite(event.usd) || event.usd < 0)) {
        throw new Error(
          `createSpendMeter.record rejected ${event.usd} USD. Supply a finite non-negative amount.`,
        );
      }
      events.push(event);
      ceilingSpendMicroUsd += runTotal([
        {
          ...event,
          batch: false,
          costMicroUsd: event.usd === null ? null : Math.round(event.usd * 1_000_000),
        },
      ]).spentMicroUsd;
      if (!event.priced) unpriced += 1;
      total += event.usd ?? 0;
      for (const listener of listeners) listener(total, event);
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
