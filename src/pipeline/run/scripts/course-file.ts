import { isJsonObject } from "../../../framework/json-object.ts";
import type { CourseFile } from "../../course/types.ts";
import { readJsonFile } from "../json-file.ts";

export function asCourseFile(value: unknown, source: string): CourseFile {
  const fail = (why: string): never => {
    throw new Error(`asCourseFile: ${source} is not a course file (${why})`);
  };
  if (!isJsonObject(value)) return fail("not an object");
  if (typeof value.courseName !== "string") fail("courseName missing");
  if (!Array.isArray(value.units)) return fail("units missing");
  for (const unit of value.units) {
    if (!isJsonObject(unit) || typeof unit.unit !== "number" || !Array.isArray(unit.lessons)) {
      fail("a unit lacks unit/lessons");
      continue;
    }
    for (const lesson of unit.lessons) {
      if (!isJsonObject(lesson) || typeof lesson.id !== "string" || !Array.isArray(lesson.topics)) {
        fail("a LESSON lacks id/topics");
      }
    }
  }
  return value as unknown as CourseFile;
}

export function readCourseFile(path: string): CourseFile {
  return asCourseFile(readJsonFile(path), path);
}

export const topicSlug = (topicId: string): string => topicId.split("::").at(-1) ?? topicId;

export function recapTerm(title: string): string {
  return title.replace(/^\d+(?:\.\d+)+\.?\s+(?=\S)/u, "");
}
