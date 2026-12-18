import { ENOUGH_SOURCES, STRONG_TIER } from "./ladder.ts";

export interface Evidence {
  readonly sources: number;
  readonly bestTier: number | null;
}

export function evidenceOf(kept: readonly { domain: string; tier: number }[]): Evidence {
  const domains = new Set(kept.map((source) => source.domain));
  const tiers = kept.map((source) => source.tier).filter((tier) => tier >= 1);
  return {
    sources: Math.min(domains.size, ENOUGH_SOURCES),
    bestTier: tiers.length === 0 ? null : Math.min(...tiers),
  };
}

export const meetsBar = (evidence: Evidence) =>
  evidence.sources >= ENOUGH_SOURCES &&
  evidence.bestTier !== null &&
  evidence.bestTier <= STRONG_TIER;

export const improved = (before: Evidence, after: Evidence) =>
  after.sources > before.sources ||
  (after.bestTier !== null && (before.bestTier === null || after.bestTier < before.bestTier));
