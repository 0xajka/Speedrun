import { cpSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { loadCourse } from "../../../src/pipeline/course/load-course.ts";
import { designSchema } from "../../../src/pipeline/prompts/design-schema.ts";
import { sha256 } from "../../../src/pipeline/run/inputs-hash.ts";
import { readJsonFile } from "../../../src/pipeline/run/json-file.ts";
import { recapTerm } from "../../../src/pipeline/run/scripts/course-file.ts";
import { asScriptCells } from "../../../src/pipeline/run/scripts/script-cell.ts";
import { checkCell } from "../../../src/pipeline/video/motion/narration.ts";
import { locateProduction } from "./inspect.ts";
import { verify } from "./integrity.ts";
import { instructionMode, usesDesign } from "./recipe.ts";
import type { Attempt } from "./workspace.ts";
import { prepareWriter } from "./writer-inputs.ts";

const screen = z.object({
  id: z.string(),
  sha256: z.string(),
  screen: z.object({ pass: z.literal(true) }),
});

function screened(dir: string) {
  const path = join(dir, "cells.json");
  const cells = asScriptCells(readJsonFile(path), path);
  const checks = z.array(screen).parse(readJsonFile(join(dir, "06-screens.json")));
  if (cells.length !== checks.length || !cells.length)
    throw new Error("resume: incomplete output checks");
  return cells.map((cell, i) => {
    checkCell(cell);
    const check = checks[i];
    if (
      cell.n !== i + 1 ||
      check?.id !== cell.id ||
      !cell.converged ||
      cell.judges !== 4 ||
      !Array.isArray(cell.failed) ||
      cell.failed.length ||
      cell.escalation !== null
    )
      throw new Error(`resume: unapproved script ${cell.id}`);
    const text = readFileSync(join(dir, "scripts", `${cell.stem}.txt`), "utf8").trim();
    if (cell.screenedScriptSha256 !== check.sha256 || sha256(text) !== check.sha256)
      throw new Error(`resume: changed narration ${cell.id}`);
    const term = cell.kind === "recap" ? recapTerm(cell.lessonTitle) : cell.term;
    return { cell: { ...cell, term, screenedScriptSha256: check.sha256 }, text };
  });
}

function verifyWriter(dir: string, manifest: ReturnType<typeof prepareWriter>["manifest"]) {
  const saved = readJsonFile(join(dir, "writing/inputs.json"));
  const { format: _format, ...inputs } = manifest;
  const pinned = {
    ...inputs,
    sha256: "9c8dfa4f814611caff3e4f97b2d352b27c216885c4d671b8d688741da29cbbe6",
  };
  if (!isDeepStrictEqual(manifest, saved) && !isDeepStrictEqual(pinned, saved))
    throw new Error("resume: LEA writer inputs have changed");
}

export async function fromScripts(run: Attempt, root: string, replay: boolean) {
  const { dir, state } = locateProduction(root);
  if (
    !state.integrity ||
    !["ready", "stopped"].includes(state.status) ||
    !existsSync(join(dir, "cells.json"))
  )
    throw new Error("resume: supply an approved LEA run");
  if (state.mode === "replay" && !replay)
    throw new Error("resume: recorded scripts require explicit --replay");
  if (existsSync(join(dir, "03-evidence.json")))
    throw new Error(
      "resume: use a supplied course. Researched goals need the full transfer check.",
    );
  const verified = await verify(dir, state.integrity.digest);
  if (verified.files !== state.integrity.count)
    throw new Error("resume: incomplete source inventory");
  run.output.writeText("course.json", readFileSync(join(dir, "course.json"), "utf8"));
  const course = loadCourse(join(run.dir, "course.json"));
  const transcripts = screened(dir);
  const writer = restoreWriter(dir, course, run, transcripts);
  const order = course.file.units.flatMap((u) =>
    u.lessons.flatMap((l) => [
      ...l.topics.map((t) => t.id),
      ...(l.topics.length > 1 ? [l.id] : []),
    ]),
  );
  if (
    !isDeepStrictEqual(
      transcripts.map((s) => s.cell.id),
      order,
    )
  )
    throw new Error("resume: expected complete LEA playback order");
  run.step("scripts");
  for (const file of ["writing/cells", "writing/finals.json", "writing/run-meta.json"])
    cpSync(join(dir, file), join(run.dir, file), { recursive: true });
  for (const file of ["writing/cost-events.json", "writing/cost-events.jsonl"]) {
    if (existsSync(join(dir, file))) cpSync(join(dir, file), join(run.dir, file));
  }
  run.include("writing");
  run.output.write("06-screens.json", readJsonFile(join(dir, "06-screens.json")));
  run.output.write("source-run.json", { mode: state.mode, directory: state.directory, verified });
  run.output.log(
    `resume: verified ${transcripts.length} screened scripts from ${state.directory} (${state.mode})`,
  );
  return { course: writer, transcripts };
}

function restoreWriter(
  dir: string,
  course: ReturnType<typeof loadCourse>,
  run: Attempt,
  transcripts: ReturnType<typeof screened>,
) {
  const saved = z
    .object({
      directInstruction: instructionMode.optional(),
      shortClips: z.literal(true).optional(),
      prompts: z.array(z.unknown()),
    })
    .parse(readJsonFile(join(dir, "writing/inputs.json")));
  if (saved.shortClips) course.shortClips = true;
  const design = z.object({ id: z.string(), plan: z.object({ design: designSchema }) });
  const designs = usesDesign(saved.directInstruction)
    ? new Map(
        z
          .array(design)
          .parse(saved.prompts)
          .map((p) => [p.id, p.plan.design]),
      )
    : undefined;
  const { manifest, course: writer } = prepareWriter(
    course,
    join(run.dir, "writing"),
    saved.directInstruction,
    new Map(transcripts.map(({ cell, text }) => [cell.id, text])),
    designs,
  );
  verifyWriter(dir, manifest);
  return writer;
}
