import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CourseFile } from "../../course/types.ts";
import type { Finals, FinalsCell } from "../finals.ts";
import { readJsonFile, writeJsonAtomic } from "../json-file.ts";
import { overrideFileName, type PlayOrder, playOrder, type ScreenOverride } from "./play-order.ts";

interface WriteScriptsArgs {
  course: CourseFile;
  finalsPath: string;
  scriptsDir: string;
  cellsPath: string;
  overridesDir: string | null;
  screenOverride?: ScreenOverride;
}

export const NUMBERED_SCRIPT = /^[0-9].*\.txt$/;

function readFinalsCells(path: string): Map<string, FinalsCell> {
  const value = readJsonFile(path);
  const cells = (value as Partial<Finals> | null)?.cells;
  if (!Array.isArray(cells)) throw new Error(`readFinalsCells: ${path} has no cells list`);
  return new Map(cells.map((cell) => [cell.id, cell]));
}

export async function writeScripts(args: WriteScriptsArgs): Promise<PlayOrder> {
  const finals = readFinalsCells(args.finalsPath);
  const overridesDir = args.overridesDir;
  const order = await playOrder(
    args.course,
    (id) => finals.get(id),
    (id) => {
      if (!overridesDir) return null;
      const file = join(overridesDir, overrideFileName(id));
      return existsSync(file) ? readFileSync(file, "utf8") : null;
    },
    args.screenOverride,
  );
  mkdirSync(args.scriptsDir, { recursive: true });
  for (const name of readdirSync(args.scriptsDir)) {
    if (NUMBERED_SCRIPT.test(name)) rmSync(join(args.scriptsDir, name));
  }
  for (const { cell, text } of order.scripts) {
    writeFileSync(join(args.scriptsDir, `${cell.stem}.txt`), `${text}\n`);
  }
  writeJsonAtomic(
    args.cellsPath,
    order.scripts.map((script) => script.cell),
  );
  return order;
}
