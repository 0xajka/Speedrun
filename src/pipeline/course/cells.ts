import type { Cell, Course, CourseLesson, CourseTopic, OrderRow } from "./types.ts";

export function lessonOf(course: Course, lessonId: string): CourseLesson {
  const lesson = course.lessonById.get(lessonId);
  if (!lesson) throw new Error(`lessonOf: ${lessonId} is not a LESSON of the course`);
  return lesson;
}

export function topicOf(course: Course, topicId: string): CourseTopic {
  const topic = course.topicById.get(topicId);
  if (!topic) throw new Error(`topicOf: ${topicId} is not a topic of the course`);
  return topic;
}

export function introMisconceptionOf(course: Course, lessonId: string): string | null {
  return lessonOf(course, lessonId).introMisconception?.trim() || null;
}

export function lessonOfTopic(course: Course, topicId: string): CourseLesson {
  const lesson = course.lessonOfTopic.get(topicId);
  if (!lesson) throw new Error(`lessonOfTopic: ${topicId} is not a topic of the course`);
  return lesson;
}

export function lessonRowsOf(course: Course, lessonId: string): OrderRow[] {
  const rows = course.rowsByLesson.get(lessonId);
  if (!rows) throw new Error(`lessonRowsOf: ${lessonId} is not a LESSON of the course`);
  return rows;
}

export function rowOf(course: Course, topicId: string): OrderRow {
  const row = course.rowsByLesson
    .get(course.lessonOfTopic.get(topicId)?.id ?? "")
    ?.find((candidate) => candidate.conceptId === topicId);
  if (!row) throw new Error(`rowOf: ${topicId} is not a topic of the course`);
  return row;
}

export function unitOfLesson(course: Course, lessonId: string): number {
  const unit = course.unitOfLesson.get(lessonId);
  if (unit === undefined)
    throw new Error(`unitOfLesson: ${lessonId} is not a LESSON of the course`);
  return unit;
}

export function topicsOfLesson(course: Course, lessonId: string): CourseTopic[] {
  return lessonOf(course, lessonId).topics;
}

export function isMultiTopicLesson(course: Course, lessonId: string): boolean {
  return topicsOfLesson(course, lessonId).length > 1;
}

export function allCells(course: Course): Cell[] {
  return course.file.units.flatMap((unit) =>
    unit.lessons.flatMap((lesson): Cell[] => [
      ...(lesson.topics.length > 1 ? [{ kind: "lesson" as const, id: lesson.id }] : []),
      ...(lesson.review
        ? []
        : lesson.topics.map((topic) => ({ kind: "topic" as const, id: topic.id }))),
    ]),
  );
}

export function lessonIdOfCell(course: Course, cell: Cell): string {
  return cell.kind === "lesson" ? lessonOf(course, cell.id).id : lessonOfTopic(course, cell.id).id;
}

export function termOf(course: Course, cell: Cell): string {
  return cell.kind === "lesson"
    ? lessonOf(course, cell.id).statement
    : topicOf(course, cell.id).term;
}

export function cellTitle(course: Course, cell: Cell): string {
  if (cell.kind === "topic") return topicOf(course, cell.id).term;
  const lesson = lessonOf(course, cell.id);
  return lesson.title || lesson.statement;
}
