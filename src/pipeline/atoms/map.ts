import { type AtomDeps, meter } from "./deps.ts";
import { extractMap, measureMap, teachTopics } from "./mapping/stages.ts";
import type { AtomMapInput, AtomMapRun } from "./mapping/types.ts";

export type { AtomMapInput, AtomMapRun };

export async function runAtomMap(input: AtomMapInput, deps: AtomDeps): Promise<AtomMapRun> {
  const metered = meter(deps);
  const extracted = await extractMap(input, metered, "standard");
  const topics = await teachTopics(extracted.topics, metered);
  const coverage = await measureMap(input, topics, metered, "standard");
  return { ...extracted, topics, coverage, costs: metered.costs };
}
