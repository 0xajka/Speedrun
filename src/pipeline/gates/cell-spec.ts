import { lessonOf, topicOf } from "../course/cells.ts";
import type { Cell, Course, CourseTopic } from "../course/types.ts";

export interface CellSpec {
  term: string;
  parentTerm: string | null;
  siblingTerms: string[];
  childTerms: string[];
}

function isTopLevelIn(topic: CourseTopic, inLesson: ReadonlySet<string>): boolean {
  return !topic.parentId || !inLesson.has(topic.parentId);
}

export function cellSpec(course: Course, cell: Cell): CellSpec {
  if (cell.kind === "lesson") {
    const lesson = lessonOf(course, cell.id);
    const inLesson = new Set(lesson.topics.map((topic) => topic.id));
    return {
      term: lesson.statement,
      parentTerm: null,
      siblingTerms: [],
      childTerms: lesson.topics
        .filter((topic) => isTopLevelIn(topic, inLesson))
        .map((topic) => topic.term),
    };
  }
  const topic = topicOf(course, cell.id);
  const lessonTopics = course.lessonOfTopic.get(topic.id)?.topics ?? [];
  const inLesson = new Set(lessonTopics.map((other) => other.id));
  const parent = isTopLevelIn(topic, inLesson)
    ? null
    : (lessonTopics.find((a) => a.id === topic.parentId) ?? null);
  const siblings = lessonTopics.filter(
    (other) =>
      other.id !== topic.id &&
      (parent ? other.parentId === parent.id : isTopLevelIn(other, inLesson)),
  );
  return {
    term: topic.term,
    parentTerm: parent?.term ?? null,
    siblingTerms: siblings.map((other) => other.term),
    childTerms: lessonTopics
      .filter((other) => other.parentId === topic.id)
      .map((other) => other.term),
  };
}

export function readabilityExemptTerms(spec: CellSpec): string[] {
  return [spec.term, spec.parentTerm ?? "", ...spec.siblingTerms, ...spec.childTerms].filter(
    (term) => term.trim().length > 0,
  );
}
