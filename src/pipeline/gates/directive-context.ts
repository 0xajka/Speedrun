import { lessonIdOfCell } from "../course/cells.ts";
import { bannedLabelsOf, renderFamilyMap } from "../course/family-map.ts";
import type { CellKind } from "../course/types.ts";
import { planConclusion } from "../prompts/closing-plan.ts";
import { readingProfile } from "../reading/profile.ts";
import { assignedCases } from "./example-lanes.ts";
import type { GateContext, GateResult } from "./types.ts";

interface DirectiveContext {
  kind: CellKind;
  term: string;
  fkMax: number;
  familyMap: () => string;
  conclusionPlan: () => string | null;
  bannedLabels: () => string[];
  positiveLane: () => string[];
}

export type DirectiveBuilder = (result: GateResult, context: DirectiveContext) => string;

const MAX_OFFENDERS = 6;

export function offenders(result: GateResult): string {
  return result.evidence.length
    ? ` Offenders: ${result.evidence.slice(0, MAX_OFFENDERS).join("; ")}.`
    : "";
}

export function directiveContext(ctx: GateContext): DirectiveContext {
  const { course, cell } = ctx;
  const lessonId = lessonIdOfCell(course, cell);
  const term =
    cell.kind === "lesson"
      ? (course.lessonById.get(cell.id)?.statement ?? "")
      : (course.topicById.get(cell.id)?.term ?? "");
  const profile = readingProfile(course.file.audience);
  return {
    kind: cell.kind,
    term,
    fkMax: cell.kind === "lesson" ? profile.introFkMax : profile.topicFkMax,
    familyMap: () => renderFamilyMap(course, lessonId, !!ctx.allocation, ctx.allocation),
    conclusionPlan: () =>
      cell.kind === "topic" ? planConclusion(course, cell.id).directive : null,
    bannedLabels: () => bannedLabelsOf(course, lessonId),
    positiveLane: () =>
      cell.kind === "topic" ? assignedCases(course, cell.id, ctx.allocation) : [],
  };
}
