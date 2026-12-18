import { lessonRowsOf, rowOf } from "../course/cells.ts";
import type { Cell, Course, OrderRow } from "../course/types.ts";

export function genusExemptReason(course: Course, conceptId: string): string | undefined {
  const reason = course.topicById.get(conceptId)?.genusExempt?.trim();
  return reason ? reason : undefined;
}

export const taughtRows = (course: Course): OrderRow[] =>
  course.order.filter((row) => !course.lessonById.get(row.lessonId)?.review);

export function allConceptTerms(course: Course): string[] {
  return taughtRows(course).map((row) => row.term);
}

export function laterConcepts(course: Course, cell: Cell): OrderRow[] {
  if (cell.kind === "topic") {
    const row = rowOf(course, cell.id);
    return taughtRows(course).filter(
      (r) => r.position > row.position && r.lessonId !== row.lessonId,
    );
  }
  const first = Math.min(...lessonRowsOf(course, cell.id).map((row) => row.position));
  return taughtRows(course).filter((r) => r.lessonId !== cell.id && r.position > first);
}
