import { suppliedLimit } from "../prompts/assessment/limit.ts";
import { lessonOf, lessonOfTopic, topicOf } from "./cells.ts";
import { labelAlternatives, norm } from "./term-variants.ts";
import { slugOf } from "./topic-id.ts";
import type { Course, CourseTopic } from "./types.ts";

export interface ExampleHome {
  topicId: string;
  label: string;
  why: string;
}

export interface Allocation extends ExampleHome {
  previous?: readonly ExampleHome[];
}

export type ExampleAssignment = {
  key: string;
  parent?: string;
  positive: { label: string; reason: string; subtype: boolean } | null;
};

export type ComparisonCase = { target: string; label: string; property: string };

export function mapQuote(value: string) {
  return value.trim().replaceAll('"', "'").replace(/\s+/g, " ");
}

export function isMemberAsExample(course: Course, topic: CourseTopic): boolean {
  if (!topic.example) return false;
  const title = ` ${norm(topic.example.label)} `;
  for (const entry of lessonOfTopic(course, topic.id).topics) {
    if (entry.parentId !== topic.id) continue;
    const names = labelAlternatives(entry.term).concat(entry.alternateNames ?? []);
    for (const name of names) {
      const word = ` ${norm(name)}`;
      if (title.includes(`${word} `) || title.includes(`${word}s `)) return true;
    }
  }
  return false;
}

function assignment(
  course: Course,
  original: CourseTopic,
  change?: ExampleHome,
): ExampleAssignment {
  const item = change ? { ...original, example: change } : original;
  const example = item.example;
  return {
    key: slugOf(item.id),
    ...(item.parentId ? { parent: slugOf(item.parentId) } : {}),
    positive: example
      ? {
          label: mapQuote(example.label),
          reason: mapQuote(example.why),
          subtype: isMemberAsExample(course, item),
        }
      : null,
  };
}

function comparisonCases(course: Course, rows: CourseTopic[]): ComparisonCase[] {
  const cases: ComparisonCase[] = [];
  for (const { id, closing: plan } of rows) {
    if (plan.mode !== "contrast") continue;
    const adjacent = topicOf(course, plan.compareWith);
    if (!adjacent.example || isMemberAsExample(course, adjacent)) continue;
    cases.push({
      target: slugOf(id),
      label: mapQuote(adjacent.example.label),
      property: mapQuote(plan.decidingProperty),
    });
  }
  return cases;
}

function finalMove(course: Course, topic: CourseTopic, supported: boolean) {
  const { closing } = topic;
  const key = slugOf(topic.id);
  if (closing.mode === "misrule") return { key, action: "correct" };
  if (closing.mode === "bound") {
    return { key, action: supported && !suppliedLimit(topic) ? "scope" : "limit" };
  }
  const partner = topicOf(course, closing.compareWith);
  return {
    key,
    action: "distinguish",
    partner: slugOf(partner.id),
    name: mapQuote(partner.term),
    lesson: lessonOfTopic(course, partner.id).id,
    reciprocal: partner.closing.mode === "contrast" && partner.closing.compareWith === topic.id,
    property: mapQuote(closing.decidingProperty),
  };
}

export function bannedLabelsOf(course: Course, lessonId: string): string[] {
  const { bannedLabels = [] } = lessonOf(course, lessonId);
  return bannedLabels
    .flatMap((line) => line.split(";"))
    .map((label) => label.trim())
    .filter(Boolean);
}

export function familyAssignments(course: Course, lessonId: string, allocation?: Allocation) {
  const { topics } = lessonOf(course, lessonId);
  const history = new Map<string, ExampleHome>();
  for (const choice of allocation?.previous ?? []) history.set(choice.topicId, choice);
  if (allocation) history.set(allocation.topicId, allocation);
  return {
    assignments: topics.map((topic) => assignment(course, topic, history.get(topic.id))),
    counterexamples: comparisonCases(course, topics),
  };
}

export function renderFamilyMap(
  course: Course,
  lessonId: string,
  supportedLimitsOnly = false,
  allocation?: Allocation,
): string {
  const { topics } = lessonOf(course, lessonId);
  const table = familyAssignments(course, lessonId, allocation);
  return JSON.stringify({
    lesson: lessonId,
    ...table,
    closing: topics.map((item) => finalMove(course, item, supportedLimitsOnly)),
    forbidden: bannedLabelsOf(course, lessonId),
  });
}

export function reservedSiblingCases(course: Course, lessonId: string, ownSlug: string) {
  const labels: string[] = [];
  for (const item of lessonOf(course, lessonId).topics) {
    if (slugOf(item.id) === ownSlug || !item.example) continue;
    if (!isMemberAsExample(course, item)) labels.push(mapQuote(item.example.label));
  }
  return labels;
}
