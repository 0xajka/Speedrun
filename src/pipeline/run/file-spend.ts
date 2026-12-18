import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { readJsonFile, writeJsonAtomic } from "./json-file.ts";
import { runTotal } from "./spend-total.ts";
import type { RunOptions, SpendMeter } from "./types.ts";

const quantity = z.number().nonnegative();
const savedEvent = z
  .object({
    vendor: z.string().nullable(),
    unit: z.string(),
    quantity,
    inputTokens: quantity,
    outputTokens: quantity,
    cacheReadTokens: quantity,
    cacheWriteTokens: quantity,
    usd: quantity.nullable(),
    batch: z.boolean().default(false),
  })
  .passthrough();
const metadata = z.object({ estimateUsd: quantity.nullable().optional() }).passthrough();

export function openFileSpend(options: RunOptions, spend: SpendMeter) {
  const path = join(options.outDir, "cost-events.json");
  const metaPath = join(options.outDir, "run-meta.json");
  const prior = existsSync(path) ? z.array(savedEvent).parse(readJsonFile(path)) : [];
  const meta = existsSync(metaPath) ? metadata.parse(readJsonFile(metaPath)) : {};
  if (
    meta.estimateUsd != null &&
    options.estimateUsd !== null &&
    options.estimateUsd !== meta.estimateUsd
  ) {
    throw new Error(
      "The estimate for this run is already fixed. Use a new output directory for a new quote.",
    );
  }
  const estimateUsd = meta.estimateUsd ?? options.estimateUsd;
  const total = runTotal(
    prior.map((e) => ({
      ...e,
      costMicroUsd: e.usd === null ? null : Math.round(e.usd * 1_000_000),
    })),
  );
  spend.begin(estimateUsd, total.spentMicroUsd);
  writeJsonAtomic(metaPath, { ...meta, estimateUsd });
  const from = spend.events.length;
  const save = () => writeJsonAtomic(path, [...prior, ...spend.events.slice(from)]);
  if (!existsSync(path)) save();
  return { estimateUsd, close: spend.onChange(save) };
}
