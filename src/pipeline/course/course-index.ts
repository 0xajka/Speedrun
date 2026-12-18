import { lookupForms } from "./term-variants.ts";
import { lessonIdProblems, slugOf, topicIdProblems } from "./topic-id.ts";
import type { Course, CourseFile, CourseLesson, CourseTopic, OrderRow } from "./types.ts";

interface CourseTables {
  order: OrderRow[];
  topicById: Map<string, CourseTopic>;
  lessonById: Map<string, CourseLesson>;
  lessonOfTopic: Map<string, CourseLesson>;
  unitOfLesson: Map<string, number>;
  rowsByLesson: Map<string, OrderRow[]>;
}

function emptyTables(): CourseTables {
  return {
    order: [],
    topicById: new Map(),
    lessonById: new Map(),
    lessonOfTopic: new Map(),
    unitOfLesson: new Map(),
    rowsByLesson: new Map(),
  };
}

function indexLesson(
  tables: CourseTables,
  lesson: CourseLesson,
  unit: number,
  problems: string[],
): void {
  problems.push(...lessonIdProblems(lesson.id));
  if (tables.lessonById.has(lesson.id)) problems.push(`duplicate LESSON id ${lesson.id}`);
  tables.lessonById.set(lesson.id, lesson);
  tables.unitOfLesson.set(lesson.id, unit);
  const rows: OrderRow[] = [];
  const slugs = new Set<string>();
  for (const topic of lesson.topics) {
    problems.push(...topicIdProblems(topic.id, lesson.id));
    const slug = slugOf(topic.id);
    if (slugs.has(slug)) problems.push(`${topic.id}: slug "${slug}" repeats inside ${lesson.id}`);
    slugs.add(slug);
    if (tables.topicById.has(topic.id)) problems.push(`duplicate topic id ${topic.id}`);
    tables.topicById.set(topic.id, topic);
    tables.lessonOfTopic.set(topic.id, lesson);
    const row: OrderRow = {
      conceptId: topic.id,
      term: topic.term,
      position: tables.order.length + 1,
      unit,
      lessonId: lesson.id,
      parentConceptId: topic.parentId,
    };
    tables.order.push(row);
    rows.push(row);
  }
  tables.rowsByLesson.set(lesson.id, rows);
}

function checkParent(
  tables: CourseTables,
  topic: CourseTopic,
  lesson: CourseLesson,
  report: Report,
): void {
  if (!topic.parentId) return;
  const parentLesson = tables.lessonOfTopic.get(topic.parentId);
  if (!parentLesson) {
    report.problems.push(`${topic.id}: parentId ${topic.parentId} is not a topic`);
  } else if (parentLesson !== lesson) {
    report.warnings.push(
      `${topic.id}: parentId ${topic.parentId} is in another LESSON (${parentLesson.id}); tiers are scoped to one LESSON, so this topic is treated as top-level in ${lesson.id} (no genus sentence is required of it)`,
    );
  } else if (positionOf(lesson, topic.parentId) > positionOf(lesson, topic.id)) {
    report.warnings.push(`${topic.id}: taught before its parent ${topic.parentId}`);
  }
}

function positionOf(lesson: CourseLesson, topicId: string): number {
  return lesson.topics.findIndex((topic) => topic.id === topicId);
}

function checkTopic(
  tables: CourseTables,
  topic: CourseTopic,
  lesson: CourseLesson,
  report: Report,
): void {
  if (topic.atoms.length === 0) {
    report.warnings.push(`${topic.id}: no atoms (the script can only restate the definition)`);
  }
  checkParent(tables, topic, lesson, report);
  if (topic.closing.mode === "contrast") {
    if (topic.closing.compareWith === topic.id)
      report.problems.push(`${topic.id}: closing partner is itself`);
    else if (!tables.topicById.has(topic.closing.compareWith)) {
      report.problems.push(
        `${topic.id}: closing compareWith ${topic.closing.compareWith} is not a topic of the course`,
      );
    }
  }
  const hasChildren = lesson.topics.some((other) => other.parentId === topic.id);
  if (topic.grain === "class" && !hasChildren) {
    report.warnings.push(
      `${topic.id}: grain "class" but no topic of ${lesson.id} names it as parent (it gets the lowest-level TYPE role, or SINGLETON if it is alone in its LESSON)`,
    );
  }
  if (topic.grain === "standalone" && hasChildren) {
    report.warnings.push(
      `${topic.id}: children found under a "standalone" topic. Treating this entry as a category`,
    );
  }
}

interface Report {
  problems: string[];
  warnings: string[];
}

function glossaryOf(topics: Iterable<CourseTopic>): string[] {
  const terms = [...topics].flatMap((topic) => [
    ...lookupForms(topic.term),
    ...(topic.alternateNames ?? []),
  ]);
  return [...new Set(terms)];
}

export function indexCourse(file: CourseFile, path: string, problems: string[]): Course {
  const tables = emptyTables();
  for (const unit of file.units) {
    for (const lesson of unit.lessons) indexLesson(tables, lesson, unit.unit, problems);
  }
  const report: Report = { problems, warnings: [] };
  for (const [topicId, topic] of tables.topicById) {
    const lesson = tables.lessonOfTopic.get(topicId);
    if (lesson) checkTopic(tables, topic, lesson, report);
  }
  return {
    file,
    path,
    ...tables,
    glossary: glossaryOf(tables.topicById.values()),
    warnings: report.warnings,
  };
}
