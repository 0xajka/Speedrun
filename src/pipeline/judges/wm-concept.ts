import { joinPrompt, promptText, wrapUntrusted } from "../prompts/untrusted.ts";
import type { ConceptFacts, JudgeCell } from "./context.ts";
import { SHORT_SCRIPT_WORDS } from "./wm-exception.ts";

export function plannedPartnerOf(cell: JudgeCell) {
  if (cell.kind === "lesson" || !cell.plan) return null;
  return cell.plan.partnerTerm;
}

export function wmConceptJson(concept: ConceptFacts, cell: JudgeCell, length: number) {
  const partner = plannedPartnerOf(cell);
  const description = {
    term: concept.term,
    definition: concept.definition,
    aliases: concept.alternateNames,
    instructionalPurpose: concept.teachingMove,
    contrastWith: partner || undefined,
  };
  const parts = [wrapUntrusted("atoms", JSON.stringify(description))];
  if (concept.alternateNames)
    parts.push(promptText`Combine all labels for this one idea in the same entry.`);
  if (cell.kind === "lesson") {
    parts.push(
      promptText`Overview: group the roster into one unit when each name has just a short gloss.`,
    );
  } else if (length <= SHORT_SCRIPT_WORDS) {
    parts.push(
      promptText`Short clip: a related contrast can occupy one additional slot if authorized. Report the actual count.`,
    );
  }
  if (partner)
    parts.push(
      promptText`The specified partner may occupy a fourth slot at any permitted length. No other extra unit is available.`,
    );
  return joinPrompt(parts);
}
