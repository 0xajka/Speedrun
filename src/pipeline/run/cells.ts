import { join } from "node:path";
import type { Cell, Course } from "../course/types.ts";
import type { CellMeta } from "./types.ts";

export const safeId = (id: string): string => id.replace(/[^a-zA-Z0-9.-]+/g, "_");

export const cellFileName = (cell: Cell): string => `${cell.kind}-${safeId(cell.id)}.json`;

export const cellFilePath = (outDir: string, cell: Cell): string =>
  join(outDir, "cells", cellFileName(cell));

export function cellMeta(course: Course, cell: Cell): CellMeta {
  if (cell.kind === "topic") {
    const topic = course.topicById.get(cell.id);
    const lesson = course.lessonOfTopic.get(cell.id);
    const row = lesson && course.rowsByLesson.get(lesson.id)?.find((r) => r.conceptId === cell.id);
    if (!topic || !lesson || !row) throw new Error(`cellMeta: unknown topic ${cell.id}`);
    return {
      id: cell.id,
      kind: "topic",
      lessonId: lesson.id,
      unit: course.unitOfLesson.get(lesson.id) ?? row.unit,
      term: topic.term,
      position: row.position,
    };
  }
  const lesson = course.lessonById.get(cell.id);
  const first = course.rowsByLesson.get(cell.id)?.[0];
  const unit = course.unitOfLesson.get(cell.id);
  if (!lesson || !first || unit === undefined)
    throw new Error(`cellMeta: unknown LESSON ${cell.id}`);
  return {
    id: cell.id,
    kind: "lesson",
    lessonId: lesson.id,
    unit,
    term: lesson.title || lesson.statement,
    position: first.position,
  };
}

function matches(course: Course, cell: Cell, lessonId: string, token: string): boolean {
  if (token.startsWith("intro:")) return cell.kind === "lesson" && cell.id === token.slice(6);
  if (course.topicById.has(token)) return cell.kind === "topic" && cell.id === token;
  if (course.lessonById.has(token)) return lessonId === token;
  return cell.kind === "topic" && cell.id.includes(token);
}

export function selectCells(
  course: Course,
  cells: readonly Cell[],
  only: readonly string[],
): Cell[] {
  if (only.length === 0) return [...cells];
  const picked = new Set<Cell>();
  for (const token of only) {
    let hits = 0;
    for (const cell of cells) {
      const lessonId =
        cell.kind === "lesson" ? cell.id : (course.lessonOfTopic.get(cell.id)?.id ?? "");
      if (matches(course, cell, lessonId, token)) {
        picked.add(cell);
        hits += 1;
      }
    }
    if (hits === 0) throw new Error(`selectCells: --only "${token}" matches no cell`);
  }
  return cells.filter((cell) => picked.has(cell));
}
