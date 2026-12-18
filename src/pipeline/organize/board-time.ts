import { notationRecord } from "../../../contracts/course/notation.ts";

const FORMULA_SECONDS = 3;
const STEP_SECONDS = 2;
const STEP_BREAK = /\\\\|\n/;

export function boardSecondsOf(notation: unknown): number {
  const parsed = notationRecord.safeParse(notation);
  if (!parsed.success) return 0;
  const lines = parsed.data.text.split(STEP_BREAK).filter((line) => line.trim() !== "").length;
  if (parsed.data.format === "code" || lines > 1) return lines * STEP_SECONDS;
  return FORMULA_SECONDS;
}
