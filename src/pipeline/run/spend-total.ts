import { priceUnitsUsd, priceUsd } from "../llm/pricing.ts";
import { PRICE_TABLE, type PriceUnit } from "../llm/pricing-table.ts";

export interface SpendRow {
  priced?: boolean;
  vendor: string | null;
  unit: string;
  quantity: number;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  cacheWriteTokens: number | null;
  batch: boolean;
  costMicroUsd: number | null;
}

export interface RunTotal {
  spentMicroUsd: number;
  unpricedCalls: number;
}

const MICRO_USD_PER_USD = 1_000_000;

const PRICE_UNITS: ReadonlySet<string> = new Set(PRICE_TABLE.map((row) => row.unit));

const isPriceUnit = (unit: string): unit is PriceUnit => PRICE_UNITS.has(unit);

const ALL_MODELS: readonly string[] = [...new Set(PRICE_TABLE.map((row) => row.model))];

function modelsOf(vendor: string | null): readonly string[] {
  return [...new Set(PRICE_TABLE.filter((row) => row.vendor === vendor).map((row) => row.model))];
}

function priceAs(model: string, row: SpendRow, batch: boolean): number | null {
  if (row.unit === "token") {
    const usage = {
      inputTokens: row.inputTokens ?? 0,
      outputTokens: row.outputTokens ?? 0,
      cacheReadTokens: row.cacheReadTokens ?? 0,
      cacheWriteTokens: row.cacheWriteTokens ?? 0,
    };
    return priceUsd(model, usage, { batch });
  }
  if (!isPriceUnit(row.unit)) return null;
  return priceUnitsUsd(model, row.unit, row.quantity, { batch });
}

function dearestIn(models: readonly string[], row: SpendRow): number | null {
  const pricesAt = (batch: boolean) =>
    models.flatMap((model) => {
      const price = priceAs(model, row, batch);
      return price === null ? [] : [price];
    });
  const batched = row.batch ? pricesAt(true) : [];
  const prices = batched.length > 0 ? batched : pricesAt(false);
  return prices.length > 0 ? Math.max(...prices) : null;
}

function dearestModelUsd(row: SpendRow): number {
  return (
    dearestIn(modelsOf(row.vendor), row) ?? dearestIn(ALL_MODELS, row) ?? Number.POSITIVE_INFINITY
  );
}

export function runTotal(rows: readonly SpendRow[]): RunTotal {
  let spentMicroUsd = 0;
  let unpricedCalls = 0;
  for (const row of rows) {
    if (row.costMicroUsd !== null) {
      if (row.priced === false) unpricedCalls += 1;
      spentMicroUsd += row.costMicroUsd;
      continue;
    }
    unpricedCalls += 1;
    spentMicroUsd += Math.ceil(dearestModelUsd(row) * MICRO_USD_PER_USD);
  }
  return { spentMicroUsd, unpricedCalls };
}
