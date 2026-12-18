import { topicOf } from "../course/cells.ts";
import type { Course, CourseExample } from "../course/types.ts";

export function assignedCases(course: Course, topicId: string, approved?: CourseExample): string[] {
  const selected = approved ?? topicOf(course, topicId).example;
  if (!selected) return [];
  return [`${selected.label} — ${selected.why} [anchor]`];
}

export function counterexampleNames(course: Course, topicId: string): string[] {
  const { closing } = topicOf(course, topicId);
  if (closing.mode !== "contrast") return [];
  const { example } = topicOf(course, closing.compareWith);
  if (!example) return [];
  return [example.label.replaceAll("**", "").trim()];
}

function features(label: string) {
  return new Set(label.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
}

function overlap(a: Set<string>, b: Set<string>, symmetric: boolean) {
  const base = symmetric ? Math.min(a.size, b.size) : a.size;
  if (!base) return false;
  let common = 0;
  for (const word of a) if (b.has(word)) common++;
  return common * 5 >= base * 3;
}

export function usesCounterexample(entry: string, labels: readonly string[]) {
  const candidate = features(entry);
  return labels.some((label) => overlap(candidate, features(label), false));
}

export function distinctCases(entries: readonly string[]) {
  const signatures: Set<string>[] = [];
  return entries.filter((entry) => {
    const signature = features(entry);
    if (signatures.some((earlier) => overlap(signature, earlier, true))) return false;
    signatures.push(signature);
    return true;
  });
}
