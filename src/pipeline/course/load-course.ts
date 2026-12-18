import { readJsonFile } from "../run/json-file.ts";
import { indexCourse } from "./course-index.ts";
import { parseCourseFile } from "./parse-course-file.ts";
import type { Course } from "./types.ts";

export function parseCourse(json: unknown, path: string): Course {
  const problems: string[] = [];
  const file = parseCourseFile(json, problems);
  const course = indexCourse(file, path, problems);
  if (problems.length > 0) {
    throw new Error(
      `parseCourse: course file ${path} is not usable:\n  - ${problems.join("\n  - ")}`,
    );
  }
  return course;
}

export function loadCourse(path: string): Course {
  return parseCourse(readJsonFile(path), path);
}
