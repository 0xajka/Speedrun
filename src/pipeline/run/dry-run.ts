import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { topicBudget } from "../config.ts";
import type { Cell, Course } from "../course/types.ts";
import { cellMeta, safeId } from "./cells.ts";
import type { PromptBuilder } from "./types.ts";

interface DryRunResult {
  dir: string;
  files: string[];
  totalBytes: number;
  largestBytes: number;
}

export function promptFileName(course: Course, cell: Cell): string {
  if (cell.kind === "lesson") return `lesson-${safeId(cell.id)}.md`;
  const position = cellMeta(course, cell).position.toString().padStart(3, "0");
  return `topic-${position}-${safeId(cell.id)}-w${topicBudget(course.shortClips).cap}.md`;
}

export function writeDryRunPrompts(
  course: Course,
  cells: readonly Cell[],
  buildPrompt: PromptBuilder,
  outDir: string,
): DryRunResult {
  const dir = join(outDir, "prompts");
  mkdirSync(dir, { recursive: true });
  const files: string[] = [];
  let totalBytes = 0;
  let largestBytes = 0;
  for (const cell of cells) {
    const prompt = buildPrompt(course, cell);
    const body = `${["# LEA · Instructions", prompt.system, "# LEA · Teaching material", prompt.user].join("\n\n")}\n`;
    const name = promptFileName(course, cell);
    writeFileSync(join(dir, name), body);
    files.push(name);
    const bytes = Buffer.byteLength(body);
    totalBytes += bytes;
    largestBytes = Math.max(largestBytes, bytes);
  }
  return { dir, files, totalBytes, largestBytes };
}
