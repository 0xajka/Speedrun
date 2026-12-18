import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadCourse } from "../load-course.ts";
import type { Course } from "../types.ts";

export const MINI_COURSE_PATH = fileURLToPath(new URL("./mini-course.json", import.meta.url));

export function miniCourse(): Course {
  return loadCourse(MINI_COURSE_PATH);
}

export function miniCourseJson(): unknown {
  return JSON.parse(readFileSync(MINI_COURSE_PATH, "utf8"));
}
