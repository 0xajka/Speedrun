import { compareText } from "../../atoms/library.ts";
import { ENOUGH_SOURCES, STRONG_TIER } from "../ladder.ts";
import { publisher, usableTier } from "./atom-library.ts";
import type { AtomCitation, AtomClaim } from "./atom-types.ts";

type Source = Pick<AtomCitation, "link" | "tier">;
type Claim = Pick<AtomClaim, "id" | "kind"> & { primary: Source; evidence: readonly Source[] };

export function supportFor(kind: AtomClaim["kind"], sources: readonly Source[], minimum: number) {
  if (!Number.isSafeInteger(minimum) || minimum < ENOUGH_SOURCES)
    throw new Error("support: invalid publisher minimum");
  const eligible = new Set<string>();
  const strong = new Set<string>();
  for (const source of sources) {
    if (!usableTier(source.tier, kind)) continue;
    const domain = publisher(source.link);
    eligible.add(domain);
    if (source.tier <= STRONG_TIER) strong.add(domain);
  }
  const removalsToFail = Math.max(0, Math.min(eligible.size - minimum + 1, strong.size));
  return {
    publishers: [...eligible],
    strong: [...strong],
    sufficient: removalsToFail > 0,
    removalsToFail,
  };
}

function affected(claim: Claim, minimum: number, omit: ReadonlySet<string>) {
  const { id, kind, primary, evidence } = claim;
  const sources = [primary, ...evidence].filter((s) => !omit.has(publisher(s.link)));
  const support = supportFor(kind, sources, minimum);
  const needsPrimary = omit.has(publisher(primary.link));
  const action = !support.sufficient ? "research" : needsPrimary ? "replace-primary" : "retain";
  return { id, ...support, needsPrimary, action } as const;
}

interface Dependency {
  domain: string;
  citedBy: string[];
  primaryFor: string[];
  losesSupport: string[];
}

function byImpact(a: Dependency, b: Dependency) {
  return (
    b.losesSupport.length - a.losesSupport.length ||
    b.citedBy.length - a.citedBy.length ||
    compareText(a.domain, b.domain)
  );
}

function essential(full: ReturnType<typeof supportFor>, domain: string, minimum: number) {
  return (
    (full.strong.length === 1 && full.strong[0] === domain) ||
    (full.publishers.length === minimum && full.publishers.includes(domain))
  );
}

function indexClaim(index: Map<string, Dependency>, claim: Claim, minimum: number) {
  const { primary, evidence, id, kind } = claim;
  const sources = [primary, ...evidence];
  const full = supportFor(kind, sources, minimum);
  if (!full.sufficient) throw new Error(`support: inadequate baseline for ${id}`);
  const anchor = publisher(primary.link);
  for (const domain of new Set(sources.map((s) => publisher(s.link)))) {
    const row: Dependency = index.get(domain) ?? {
      domain,
      citedBy: [],
      primaryFor: [],
      losesSupport: [],
    };
    row.citedBy.push(id);
    if (domain === anchor) row.primaryFor.push(id);
    if (essential(full, domain, minimum)) row.losesSupport.push(id);
    index.set(domain, row);
  }
}

export function dependencies(
  claims: readonly Claim[],
  minimum: number,
  omitted: readonly string[],
) {
  const index = new Map<string, Dependency>();
  if (new Set(claims.map((c) => c.id)).size !== claims.length)
    throw new Error("support: repeated claim");
  const atoms = [];
  const omit = new Set(omitted.map((name) => name.trim().toLowerCase()));
  for (const claim of claims) {
    indexClaim(index, claim, minimum);
    atoms.push(affected(claim, minimum, omit));
  }
  for (const name of omit)
    if (!index.has(name)) throw new Error(`support: no admitted source for ${name}`);
  return {
    minimum,
    omitted: [...omit],
    admitted: claims.length,
    supported: atoms.filter((a) => a.sufficient).length,
    survivesAnySingleLoss: atoms.filter((a) => a.removalsToFail > 1).length,
    publishers: [...index.values()].sort(byImpact),
    atoms,
  };
}
