import { estimateTokensUsd, priceUnitsUsd } from "../llm/pricing.ts";
import { PRICE_TABLE, type PriceUnit, type PriceVendor } from "../llm/pricing-table.ts";
import type { ModelUsage } from "../model/types.ts";

function highestPrice(vendor: PriceVendor | null, priceOf: (model: string) => number | null) {
  const models = new Set(
    PRICE_TABLE.filter((row) => vendor === null || row.vendor === vendor).map((row) => row.model),
  );
  const prices = [...models].map(priceOf).filter((price) => price !== null);
  return prices.length > 0 ? Math.max(...prices) : null;
}

export function dearestUnitsUsd(vendor: PriceVendor | null, unit: PriceUnit, quantity: number) {
  return highestPrice(vendor, (model) => priceUnitsUsd(model, unit, quantity));
}

export function dearestTokensUsd(vendor: PriceVendor | null, usage: ModelUsage, batch: boolean) {
  if (batch) {
    const batched = highestPrice(vendor, (model) => estimateTokensUsd(model, usage, batch));
    if (batched !== null) return batched;
  }
  return highestPrice(vendor, (model) => estimateTokensUsd(model, usage, false));
}
