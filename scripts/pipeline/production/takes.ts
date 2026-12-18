import { copyFileSync, existsSync, lstatSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { sha256 } from "../../../src/pipeline/run/inputs-hash.ts";
import { readJsonFile, writeJsonAtomic } from "../../../src/pipeline/run/json-file.ts";
import type { ScriptCell } from "../../../src/pipeline/run/scripts/script-cell.ts";
import { checkCell } from "../../../src/pipeline/video/motion/narration.ts";
import { fileDigest } from "../../../src/pipeline/video/motion/render.ts";
import type { Narration } from "../../../src/pipeline/video/motion/timeline.ts";
import { importElevenLabsTake } from "./elevenlabs.ts";

const INDEX = "voice.json";

function copyTakes(cells: readonly ScriptCell[], src: string, dst: string, supplied = false) {
  mkdirSync(dst, { recursive: true });
  for (const cell of cells) {
    checkCell(cell);
    const files = [".words.json", ".mp3"].map((suffix) => {
      const name = cell.stem + suffix;
      const input = join(src, name);
      return { name, input, file: lstatSync(input, { throwIfNoEntry: false }) };
    });
    if (supplied && files.every(({ file }) => !file)) {
      importElevenLabsTake(cell, join(src, `${cell.stem}.json`), join(dst, cell.stem));
      continue;
    }
    if (files.some(({ file }) => !file?.isFile() || !file.size))
      throw new Error(`voice: missing audio or timing data for ${cell.id}`);
    for (const { input, name } of files) copyFileSync(input, join(dst, name));
  }
}

export function restoreTakes(
  cells: readonly ScriptCell[],
  dst: string,
  supplied: string | null,
  replay: string | null,
) {
  const recorded = replay && join(replay, "audio");
  const src = supplied ?? (recorded && existsSync(recorded) ? recorded : null);
  if (!src) return null;
  if (!supplied && !existsSync(join(src, INDEX)))
    throw new Error("voice: recorded audio needs a voice manifest");
  copyTakes(cells, src, dst, supplied !== null);
  return src;
}

export async function indexTakes(
  narrations: readonly Narration[],
  dir: string,
  source: string | null,
  recordDir: string | null,
) {
  const takes = [];
  for (const { cell, script, words, duration } of narrations) {
    const base = join(dir, cell.stem);
    takes.push({
      id: cell.id,
      stem: cell.stem,
      words: words.length,
      seconds: duration,
      scriptSha256: sha256(script),
      timingSha256: await fileDigest(`${base}.words.json`),
      audioSha256: await fileDigest(`${base}.mp3`),
    });
  }
  const manifest = { format: "voice-takes-v1", takes };
  const prior = source && join(source, INDEX);
  if (prior && existsSync(prior) && !isDeepStrictEqual(readJsonFile(prior), manifest))
    throw new Error("voice: supplied takes differ from their voice manifest");
  writeJsonAtomic(join(dir, INDEX), manifest);
  if (recordDir) {
    copyTakes(
      narrations.map((n) => n.cell),
      dir,
      recordDir,
    );
    writeJsonAtomic(join(recordDir, INDEX), manifest);
  }
  return manifest;
}
