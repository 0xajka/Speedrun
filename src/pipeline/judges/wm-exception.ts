import type { familyAssignments } from "../course/family-map.ts";
import { gateResult } from "../gates/gate-result.ts";
import type { GateResult } from "../gates/types.ts";

export const SHORT_SCRIPT_WORDS = 75;
export interface LoadItem {
  readonly text: string;
  readonly novel: boolean;
}

interface ComparisonBudget {
  cap: number;
  wordCount: number;
  kind: "lesson" | "topic";
  assignedComparisons: readonly string[];
  permittedComparisons: readonly string[];
}

type Assignments = ReturnType<typeof familyAssignments>;

function vocabulary(value: string) {
  return new Set<string>(value.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []);
}

function covers(haystack: Set<string>, needle: Set<string>) {
  if (!needle.size) return false;
  for (const fragment of needle) if (!haystack.has(fragment)) return false;
  return true;
}

export function comparisonVocabulary(table: Assignments, target: string, own: string): string[] {
  const reserved = new Set<string>();
  const alternatives = new Set<string>();
  for (const { key, positive } of table.assignments) {
    if (key === own) {
      if (positive) reserved.add(positive.label.toLowerCase());
    } else {
      alternatives.add(key.replaceAll("-", " "));
      if (positive) alternatives.add(positive.label);
    }
  }
  for (const pair of table.counterexamples) {
    if (pair.target === own) alternatives.add(pair.label);
  }
  const familiar = vocabulary(target);
  return Array.from(alternatives).filter((label) => {
    const words = vocabulary(label);
    return words.size && !reserved.has(label.toLowerCase()) && !covers(familiar, words);
  });
}

export function allowOneComparison(
  gate: GateResult,
  audit: { count: number; elements: LoadItem[] },
  budget: ComparisonBudget,
): GateResult {
  const excess = audit.count - budget.cap;
  if (excess !== 1 || budget.kind === "lesson" || gate.pass) return gate;

  const planned = budget.assignedComparisons.map(vocabulary);
  const alternatives =
    budget.wordCount <= SHORT_SCRIPT_WORDS ? budget.permittedComparisons.map(vocabulary) : [];
  let authorized: string | undefined;
  for (const item of audit.elements) {
    if (!item.novel) continue;
    const terms = vocabulary(item.text);
    if (planned.some((label) => covers(terms, label))) {
      authorized = "assigned comparison";
      break;
    }
    if (alternatives.some((label) => covers(terms, label))) authorized = "short comparison";
  }
  return authorized
    ? gateResult(
        gate.gate,
        true,
        `${gate.detail} One additional unit qualifies as the ${authorized}.`,
      )
    : gate;
}
