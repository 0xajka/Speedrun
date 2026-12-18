import { isJsonObject } from "../../../framework/json-object.ts";
export type ScriptKind = "topic" | "recap";

export interface ScriptCell {
  n: number;
  stem: string;
  id: string;
  kind: ScriptKind;
  unit: number;
  unitTitle: string;
  lesson: string;
  lessonTitle: string;
  lessonStatement: string;
  term: string;
  words: number;
  converged: boolean;
  madeBy: string | null;
  checkedBy: string | null;
  checkerModel?: string | null;
  screenedScriptSha256?: string;
  rounds: number;
  failed: string[];
  escalation: string | null;
  gates: number;
  judges: number;
  definition: string | null;
}

export function asScriptCells(value: unknown, source: string): ScriptCell[] {
  if (!Array.isArray(value)) throw new Error(`asScriptCells: ${source} is not a list`);
  for (const cell of value) {
    if (
      !isJsonObject(cell) ||
      typeof cell.stem !== "string" ||
      typeof cell.id !== "string" ||
      typeof cell.n !== "number" ||
      (cell.kind !== "topic" && cell.kind !== "recap")
    ) {
      throw new Error(`asScriptCells: ${source} has an entry without n/stem/id/kind`);
    }
  }
  return value as ScriptCell[];
}
