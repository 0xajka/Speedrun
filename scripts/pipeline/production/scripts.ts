import { join } from "node:path";
import { z } from "zod";
import type { AtomDeps } from "../../../src/pipeline/atoms/deps.ts";
import { allCells } from "../../../src/pipeline/course/cells.ts";
import type { Course } from "../../../src/pipeline/course/types.ts";
import {
  teachingExchangeFor,
  teachingPlanFor,
} from "../../../src/pipeline/prompts/assessment/teaching-plan.ts";
import { sha256 } from "../../../src/pipeline/run/inputs-hash.ts";
import { readJsonFile } from "../../../src/pipeline/run/json-file.ts";
import type { ScriptCell } from "../../../src/pipeline/run/scripts/script-cell.ts";
import type { ProductionArgs } from "./args.ts";
import { currentInstruction, type InstructionMode } from "./recipe.ts";
import type { Attempt } from "./workspace.ts";
import { writeCourse } from "./writer.ts";
import { prepareWriter } from "./writer-inputs.ts";

const planFile = z.object({
  format: z.literal("teaching-plans-v1"),
  courseHash: z.string(),
  cells: z.array(
    z.object({
      cell: z.object({ id: z.string() }),
      prior: z.array(z.object({ topicId: z.string() })),
    }),
  ),
});

function lessonPlans(course: Course, run: Attempt, external: boolean) {
  const cells = allCells(course);
  const courseHash = sha256(JSON.stringify(course.file));
  if (external)
    run.output.write("05-plans.json", {
      format: "teaching-plans-v1",
      courseHash,
      cells: cells.map((c) => teachingPlanFor(course, c)),
    });
  const file = planFile.parse(readJsonFile(join(run.dir, "05-plans.json")));
  if (file.courseHash !== courseHash)
    throw new Error("scripts: teaching plans no longer match the course");
  const priors = new Map(file.cells.map((p) => [p.cell.id, p.prior.map((t) => t.topicId)]));
  if (priors.size !== cells.length || cells.some((c) => !priors.has(c.id)))
    throw new Error("scripts: expected one plan per script");
  return new Map(cells.map((c) => [c.id, teachingPlanFor(course, c, priors.get(c.id))]));
}

export function prepareScripts(
  run: Attempt,
  input: Course,
  direct: InstructionMode = currentInstruction,
) {
  run.step("prompts");
  const writer = prepareWriter(input, join(run.dir, "writing"), direct);
  run.include("writing");
  const { revision, prompts, harness } = writer.manifest;
  run.output.log(`LEA ${revision.slice(0, 7)} ${harness}: ${prompts.length} prompts`);
  return writer.course;
}

export async function makeScripts(
  args: ProductionArgs,
  run: Attempt,
  deps: AtomDeps,
  writer: Course,
) {
  run.step("scripts");
  const plans = lessonPlans(writer, run, !!args.input.course);
  const result = await writeCourse(writer, run, deps, args);
  if (!result.ready) return result;
  return publish(run, plans, result.transcripts);
}

type Transcript = { text: string; cell: ScriptCell & { screenedScriptSha256: string } };

export function publishResumed(run: Attempt, course: Course, transcripts: Transcript[]) {
  return publish(run, lessonPlans(course, run, true), transcripts);
}

function publish(run: Attempt, plans: ReturnType<typeof lessonPlans>, transcripts: Transcript[]) {
  if (transcripts.length !== plans.size)
    throw new Error("scripts: wrong number of screened scripts");
  const exchanges = transcripts.map(({ text, cell }) => {
    const plan = plans.get(cell.id);
    if (!plan) throw new Error(`scripts: missing plan for ${cell.id}`);
    return { id: cell.id, check: plan.checks[0], exchange: teachingExchangeFor(plan, text) };
  });
  run.output.write("06-exchanges.json", exchanges);
  for (const { text, cell } of transcripts)
    run.output.writeText(`scripts/${cell.stem}.txt`, `${text}\n`);
  const cells = transcripts.map((s) => s.cell);
  run.output.write("cells.json", cells);
  return { ready: true, cells, exchanges, transcripts, plans } as const;
}

export type ApprovedScripts = Extract<Awaited<ReturnType<typeof makeScripts>>, { ready: true }>;
