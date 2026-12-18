import { splitTitle } from "../prompts/title.ts";
import type { CourseFile, CourseLesson, CourseTopic, CourseUnit } from "./types.ts";

const MIN_LESSONS_TO_REVIEW = 2;
const SLUG_UNSAFE = /[^a-z0-9-]+/g;

function memberOf(reviewId: string, lesson: CourseLesson): CourseTopic {
  return {
    id: `${reviewId}::l-${lesson.id.toLowerCase().replaceAll(SLUG_UNSAFE, "-")}`,
    term: splitTitle(lesson.title).topicName || lesson.title,
    grain: "standalone",
    parentId: null,
    definition: lesson.statement,
    atoms: [lesson.statement],
    example: null,
    closing: { mode: "bound", scopeLimit: lesson.statement },
    type: "concept",
  };
}

function reviewOf(unit: CourseUnit, reviewId: string): CourseLesson {
  const lessons = unit.lessons.filter((lesson) => !lesson.review);
  return {
    id: reviewId,
    title: `${unit.title}: review`,
    statement: unit.title,
    atoms: lessons.map((lesson) => lesson.statement),
    introMisconception: null,
    topics: lessons.map((lesson) => memberOf(reviewId, lesson)),
    review: true,
  };
}

export function withUnitReviews(
  file: CourseFile,
  reviewIdOf: (unit: CourseUnit) => string | null,
): CourseFile {
  return {
    ...file,
    units: file.units.map((unit) => {
      const reviewId = reviewIdOf(unit);
      const lessons = unit.lessons.filter((lesson) => !lesson.review);
      if (reviewId === null || lessons.length < MIN_LESSONS_TO_REVIEW) return unit;
      return { ...unit, lessons: [...lessons, reviewOf(unit, reviewId)] };
    }),
  };
}
