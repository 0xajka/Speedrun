import type {
  Cell,
  Course,
  CourseFile,
  CourseLesson,
  CourseTopic,
  OrderRow,
} from "../course/types.ts";

function fixtureTopic(id: string, term: string, parentId: string | null = null): CourseTopic {
  return {
    id,
    term,
    grain: "standalone",
    parentId,
    definition: `${term} is a thing.`,
    atoms: [`${term} fact.`],
    example: { label: `an example of ${term}`, why: "it fits" },
    closing: { mode: "bound", scopeLimit: "a bound" },
  };
}

function fixtureLesson(id: string, title: string, topics: CourseTopic[]): CourseLesson {
  return {
    id,
    title,
    statement: `${title} statement.`,
    atoms: [`${title} lesson fact.`],
    introMisconception: null,
    topics,
  };
}

export function fixtureCourseFile(): CourseFile {
  return {
    courseName: "Test Course: Basics",
    courseCode: "TST",
    units: [
      {
        unit: 1,
        title: "First unit",
        lessons: [
          fixtureLesson("T-1.A", "1.1 Alpha group", [
            fixtureTopic("T-1.A::alpha", "alpha"),
            fixtureTopic("T-1.A::beta", "beta"),
          ]),
          fixtureLesson("T-1.B", "1.2 Gamma alone", [fixtureTopic("T-1.B::gamma", "gamma")]),
        ],
      },
      {
        unit: 2,
        title: "Second unit",
        lessons: [
          fixtureLesson("T-2.A", "2.1 Delta group", [
            fixtureTopic("T-2.A::delta", "delta"),
            fixtureTopic("T-2.A::delta-wave", "delta wave", "T-2.A::delta"),
          ]),
        ],
      },
    ],
  };
}

export function fixtureCourse(file: CourseFile = fixtureCourseFile()): Course {
  const order: OrderRow[] = [];
  const topicById = new Map<string, CourseTopic>();
  const lessonById = new Map<string, CourseLesson>();
  const lessonOfTopic = new Map<string, CourseLesson>();
  const unitOfLesson = new Map<string, number>();
  const rowsByLesson = new Map<string, OrderRow[]>();
  for (const unit of file.units) {
    for (const lesson of unit.lessons) {
      lessonById.set(lesson.id, lesson);
      unitOfLesson.set(lesson.id, unit.unit);
      const rows: OrderRow[] = [];
      for (const topic of lesson.topics) {
        const row: OrderRow = {
          conceptId: topic.id,
          term: topic.term,
          position: order.length + 1,
          unit: unit.unit,
          lessonId: lesson.id,
          parentConceptId: topic.parentId,
        };
        order.push(row);
        rows.push(row);
        topicById.set(topic.id, topic);
        lessonOfTopic.set(topic.id, lesson);
      }
      rowsByLesson.set(lesson.id, rows);
    }
  }
  return {
    file,
    path: "/fixture/course.json",
    order,
    topicById,
    lessonById,
    lessonOfTopic,
    unitOfLesson,
    rowsByLesson,
    glossary: order.map((row) => row.term),
    warnings: [],
  };
}

export function fixtureCells(course: Course): Cell[] {
  const cells: Cell[] = [];
  for (const unit of course.file.units) {
    for (const lesson of unit.lessons) {
      if (lesson.topics.length > 1) cells.push({ kind: "lesson", id: lesson.id });
      for (const topic of lesson.topics) cells.push({ kind: "topic", id: topic.id });
    }
  }
  return cells;
}
