import type { CourseFile } from "../course/types.ts";
import { wrapUntrusted } from "./untrusted.ts";

const DEFAULT_AUDIENCE = "a general learner";

function subjectOf(file: CourseFile): string {
  return file.subject?.trim() || file.courseName;
}

export function briefBlock(file: CourseFile): string {
  return wrapUntrusted(
    "atoms",
    [
      `Subject: ${subjectOf(file)}`,
      `Audience: ${file.audience?.trim() || DEFAULT_AUDIENCE}`,
      ...(file.depth?.trim() ? [`Depth: ${file.depth.trim()}`] : []),
    ].join("\n"),
  );
}
