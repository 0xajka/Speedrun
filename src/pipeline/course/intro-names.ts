import { labelAlternatives, lookupForms } from "./term-variants.ts";
import type { TierRow } from "./tiers.ts";
import type { Course } from "./types.ts";

export function alternateNamesOf(course: Course, conceptId: string): string[] {
  return course.topicById.get(conceptId)?.alternateNames ?? [];
}

export function rowNames(course: Course, row: TierRow): string[] {
  const names = [...labelAlternatives(row.term), ...alternateNamesOf(course, row.conceptId)];
  return [...new Set(names)].filter((name) => name.length > 1);
}

export function introLessonTerms(rows: TierRow[]): string[] {
  return [...new Set(rows.flatMap((row) => lookupForms(row.term)))];
}

export function spokenMemberName(term: string): string {
  return labelAlternatives(term)[0] ?? term;
}
