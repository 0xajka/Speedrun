import type { ModelUsage } from "../model/types.ts";
import {
  PRICE_TABLE,
  type PriceRow,
  type PriceUnit,
  type PriceVendor,
  VENDOR_MODEL_IDS,
} from "./pricing-table.ts";

export interface PriceOptions {
  batch?: boolean;
}

type PriceLine = readonly [PriceUnit, number];

function indexRows(): Map<string, Map<PriceUnit, PriceRow>> {
  const byModel = new Map<string, Map<PriceUnit, PriceRow>>();
  for (const row of PRICE_TABLE) {
    const units = byModel.get(row.model) ?? new Map<PriceUnit, PriceRow>();
    if (units.has(row.unit)) {
      throw new Error(`pricing: the price table has two ${row.unit} rows for ${row.model}`);
    }
    units.set(row.unit, row);
    byModel.set(row.model, units);
  }
  for (const [vendorId, tableModel] of Object.entries(VENDOR_MODEL_IDS)) {
    const units = byModel.get(tableModel);
    if (units === undefined) {
      throw new Error(`pricing: ${vendorId} points at ${tableModel}, which has no price rows`);
    }
    byModel.set(vendorId, units);
  }
  return byModel;
}

const ROWS_BY_MODEL = indexRows();

function priceLines(
  model: string,
  lines: readonly PriceLine[],
  batch: boolean,
  promptTokens: number,
): number | null {
  const units = ROWS_BY_MODEL.get(model);
  if (units === undefined) return null;
  let usd = 0;
  for (const [unit, quantity] of lines) {
    if (!Number.isFinite(quantity) || quantity < 0) {
      throw new Error(`pricing: invalid quantity for ${unit}: ${quantity}`);
    }
    if (quantity === 0) continue;
    const rate = unitRate(units.get(unit), batch, promptTokens);
    if (rate === null) return null;
    usd += quantity * rate.usdPerUnit * rate.multiplier * rate.tier;
  }
  return usd;
}

function unitRate(
  row: PriceRow | undefined,
  batch: boolean,
  promptTokens: number,
): { usdPerUnit: number; multiplier: number; tier: number } | null {
  if (row === undefined) return null;
  const longPrompt = row.longPromptAbove !== null && promptTokens > row.longPromptAbove;
  const tier = longPrompt ? row.longPromptMultiplier : 1;
  const multiplier = batch ? row.batchMultiplier : 1;
  if (tier === null || multiplier === null) return null;
  return { usdPerUnit: row.usdPerUnit, multiplier, tier };
}

export function priceUsd(
  model: string,
  usage: ModelUsage,
  options: PriceOptions = {},
): number | null {
  const promptTokens = usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
  return priceLines(
    model,
    [
      ["inputToken", usage.inputTokens],
      ["outputToken", usage.outputTokens],
      ["cacheRead", usage.cacheReadTokens],
      ["cacheWrite5m", usage.cacheWriteTokens],
    ],
    options.batch ?? false,
    promptTokens,
  );
}

export function estimateTokensUsd(model: string, usage: ModelUsage, batch: boolean): number | null {
  const units = ROWS_BY_MODEL.get(model);
  if (!units) return null;
  const cacheReadTokens = units.has("cacheRead") ? usage.cacheReadTokens : 0;
  const cacheWriteTokens = units.has("cacheWrite5m") ? usage.cacheWriteTokens : 0;
  const unlistedTokens =
    usage.cacheReadTokens - cacheReadTokens + usage.cacheWriteTokens - cacheWriteTokens;
  return priceUsd(
    model,
    {
      inputTokens: usage.inputTokens + unlistedTokens,
      outputTokens: usage.outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
    },
    { batch },
  );
}

export function priceUnitsUsd(
  model: string,
  unit: PriceUnit,
  quantity: number,
  options: PriceOptions = {},
): number | null {
  const promptTokens = ["inputToken", "cacheRead", "cacheWrite5m", "cacheWrite1h"].includes(unit)
    ? quantity
    : 0;
  return priceLines(model, [[unit, quantity]], options.batch ?? false, promptTokens);
}

export function vendorOf(model: string): PriceVendor | null {
  const units = ROWS_BY_MODEL.get(model);
  if (units === undefined) {
    return PRICE_TABLE.find((row) => model.startsWith(`${row.vendor}/`))?.vendor ?? null;
  }
  const [first] = units.values();
  return first?.vendor ?? null;
}
