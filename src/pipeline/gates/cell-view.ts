import { topicBudget } from "../config.ts";
import { lessonIdOfCell, lessonRowsOf } from "../course/cells.ts";
import { overviewPacing } from "../course/intro-budget.ts";
import { rowNames } from "../course/intro-names.ts";
import { lookupForms } from "../course/term-variants.ts";
import { groupByOverviewRole } from "../course/tiers.ts";
import type { Course, OrderRow } from "../course/types.ts";
import { permittedTermsForClose } from "../prompts/closing-plan.ts";
import { type CellSpec, cellSpec } from "./cell-spec.ts";
import { laterConcepts } from "./course-facts.ts";
import type { FutureConcept } from "./future-concepts.ts";
import type { IntroRow } from "./intro-rows.ts";
import type { GateContext } from "./types.ts";

export interface CellView {
  lessonId: string;
  lessonRows: OrderRow[];
  spec: CellSpec;
  cap: number;
  lexicon: string[];
  future: FutureConcept[];
  allowedAlternatives: string[];
}

export function introRowOf(course: Course, row: OrderRow): IntroRow {
  return {
    conceptId: row.conceptId,
    term: row.term,
    parentConceptId: row.parentConceptId,
    names: rowNames(course, row),
  };
}

export function cellView(ctx: GateContext): CellView {
  const { course, cell } = ctx;
  const lessonId = lessonIdOfCell(course, cell);
  const lessonRows = lessonRowsOf(course, lessonId);
  const spec = cellSpec(course, cell);
  const cap =
    cell.kind === "topic"
      ? topicBudget(course.shortClips).cap
      : overviewPacing(groupByOverviewRole(lessonRows).members.length, course.shortClips).cap;
  return {
    lessonId,
    lessonRows,
    spec,
    cap,
    lexicon: [...lessonRows.flatMap((row) => lookupForms(row.term)), ...course.glossary],
    future: laterConcepts(course, cell).map((row) => ({
      conceptId: row.conceptId,
      term: row.term,
    })),
    allowedAlternatives: [
      spec.term,
      ...spec.childTerms,
      ...(cell.kind === "topic" ? permittedTermsForClose(course, cell.id) : []),
    ],
  };
}
