import { isJsonObject } from "../../framework/json-object.ts";
import type { Cell } from "../course/types.ts";
import { cellFilePath } from "./cells.ts";
import { readJsonIfPresent, writeJsonAtomic } from "./json-file.ts";
import type { StoredCell } from "./types.ts";

export function isStoredCell(value: unknown): value is StoredCell {
  return (
    isJsonObject(value) &&
    typeof value.id === "string" &&
    (value.kind === "topic" || value.kind === "lesson") &&
    typeof value.inputsHash === "string" &&
    Array.isArray(value.history) &&
    isJsonObject(value.cost) &&
    (value.final === null || isJsonObject(value.final))
  );
}

export function readStoredCell(outDir: string, cell: Cell): StoredCell | null {
  const value = readJsonIfPresent(cellFilePath(outDir, cell));
  return isStoredCell(value) ? value : null;
}

export function writeStoredCell(outDir: string, record: StoredCell): void {
  writeJsonAtomic(cellFilePath(outDir, record), record);
}
