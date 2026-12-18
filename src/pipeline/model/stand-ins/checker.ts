import type { ModelDriverName } from "../types.ts";

const COMPANIES = ["anthropic", "openai", "mistral"] as const;
export type Company = (typeof COMPANIES)[number];
export type CheckedBy = Company | "stand-in";

export interface ClaudeRoute {
  model: string;
  standsInFor: string | null;
}

const GATEWAY_CLAUDE = /^anthropic\/(claude-[a-z0-9.-]+)$/;

export function routeToClaude(requested: string, checkerModel: string): ClaudeRoute {
  if (requested.startsWith("claude-")) return { model: requested, standsInFor: null };
  const gatewayId = GATEWAY_CLAUDE.exec(requested)?.[1];
  if (gatewayId) return { model: gatewayId.replaceAll(".", "-"), standsInFor: null };
  return { model: checkerModel, standsInFor: requested };
}

const COMPANY_OF_PREFIX: readonly [RegExp, Company][] = [
  [/^(anthropic\/|claude-)/, "anthropic"],
  [/^(openai\/|gpt-)/, "openai"],
  [/^mistral\//, "mistral"],
];

export function companyOf(model: string): Company | null {
  if (!/^(?:[a-z0-9.-]+\/)?[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(model)) return null;
  return COMPANY_OF_PREFIX.find(([prefix]) => prefix.test(model))?.[1] ?? null;
}

function companyOrThrow(model: string, role: string): Company {
  const company = companyOf(model);
  if (company === null) {
    throw new Error(`checker: the ${role} model ${model} belongs to no company this build knows`);
  }
  return company;
}

export interface Provenance {
  madeBy: Company;
  checkedBy: CheckedBy;
  checkerModel: string;
}

export function hasCheckerProvenance(record: {
  model: string;
  madeBy: Company | null;
  checkedBy: CheckedBy | null;
  checkerModel: string | null;
}): boolean {
  if (
    !record.madeBy ||
    typeof record.model !== "string" ||
    companyOf(record.model) !== record.madeBy ||
    typeof record.checkerModel !== "string"
  )
    return false;
  const company = companyOf(record.checkerModel);
  return (
    company !== null &&
    company !== record.madeBy &&
    (record.checkedBy === company || record.checkedBy === "stand-in")
  );
}

export function provenanceFor(
  driver: ModelDriverName,
  writerModel: string,
  checkerModel: string,
): Provenance {
  const madeBy = companyOrThrow(writerModel, "writer");
  const checker = companyOrThrow(checkerModel, "checker");
  if (checker === madeBy) {
    throw new Error(
      `checker: ${checkerModel} checks a script ${writerModel} wrote, and both are ${madeBy}; the checker must be another company`,
    );
  }
  return { madeBy, checkedBy: driver === "gateway" ? checker : "stand-in", checkerModel };
}
