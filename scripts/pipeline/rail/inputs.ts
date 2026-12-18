import { existsSync, lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { loadCourse } from "../../../src/pipeline/course/load-course.ts";
import { readJsonFile } from "../../../src/pipeline/run/json-file.ts";
import { asScriptCells } from "../../../src/pipeline/run/scripts/script-cell.ts";
import { checkCell, loadNarrations } from "../../../src/pipeline/video/motion/narration.ts";
import { fileDigest } from "../../../src/pipeline/video/motion/render.ts";
import { locateProduction } from "../production/inspect.ts";
import { verify } from "../production/integrity.ts";
import { writerProfile } from "../production/writer-inputs.ts";
import { railCaptions, railTimeline } from "./timeline.ts";

const nativeBase = "video/distance-and-displacement";
const digest = z.string().regex(/^[a-f0-9]{64}$/u);
const nativeMetadata = z.object({
  repository: z.literal(writerProfile.repository),
  revision: z.literal(writerProfile.revision),
  courseSha256: digest,
  video: z.object({ sha256: digest }),
});

async function checkOriginal(dir: string) {
  const hashes = z.record(z.string(), digest).parse(readJsonFile(join(dir, "checksums.json")));
  const check = async (name: string) => {
    const path = join(dir, name);
    if (!lstatSync(path).isFile() || hashes[name] !== (await fileDigest(path)))
      throw new Error(`Rail motion: changed LEA artifact ${name}`);
  };
  await Promise.all(
    ["cells.json", "course.json", "result.json", `${nativeBase}.mp4`, `${nativeBase}.srt`].map(
      check,
    ),
  );
  const meta = nativeMetadata.parse(readJsonFile(join(dir, "result.json")));
  if (
    meta.courseSha256 !== hashes["course.json"] ||
    meta.video.sha256 !== hashes[`${nativeBase}.mp4`]
  )
    throw new Error("Rail motion: input course or narration differs from LEA results");
  return check;
}

function files(dir: string) {
  const cellsPath = join(dir, "cells.json");
  const cells = asScriptCells(readJsonFile(cellsPath), cellsPath);
  if (cells.length !== 3) throw new Error("Rail motion needs two topics and a recap");
  for (const cell of cells) {
    checkCell(cell);
    if (
      cell.converged !== true ||
      !Array.isArray(cell.failed) ||
      cell.failed.length ||
      cell.escalation !== null ||
      cell.judges !== 4
    )
      throw new Error(`Rail motion: ${cell.id} did not pass the script checks`);
  }
  return {
    course: loadCourse(join(dir, "course.json")),
    cells,
    scriptsDir: join(dir, "scripts"),
    audioDir: join(dir, "audio"),
  };
}

export async function railInput(root: string) {
  if (existsSync(join(root, "run.json")) || existsSync(join(root, "production.json"))) {
    const { dir, state } = locateProduction(root);
    if (!state.integrity || !["stopped", "ready"].includes(state.status))
      throw new Error("Rail motion needs a completed run with narration");
    const verified = await verify(dir, state.integrity.digest);
    if (verified.files !== state.integrity.count)
      throw new Error("Rail motion: incomplete artifact inventory");
    const material = files(dir);
    if (material.cells.some((c) => !c.screenedScriptSha256))
      throw new Error("Rail motion needs screened scripts");
    return { dir, takes: loadNarrations(material), original: null };
  }
  const check = await checkOriginal(root);
  const material = files(root);
  for (const { stem } of material.cells) {
    await Promise.all([
      check(`scripts/${stem}.txt`),
      check(`audio/${stem}.mp3`),
      check(`audio/${stem}.words.json`),
    ]);
  }
  const takes = loadNarrations(material);
  if (
    railCaptions(railTimeline(takes)).srt !== readFileSync(join(root, `${nativeBase}.srt`), "utf8")
  )
    throw new Error("Rail motion: caption timings do not match the narration");
  return { dir: root, takes, original: join(root, `${nativeBase}.mp4`) };
}
