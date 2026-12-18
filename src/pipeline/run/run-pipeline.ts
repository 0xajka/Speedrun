import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { openCostJournal } from "../cost/run-journal.ts";
import type { Cell, Course } from "../course/types.ts";
import { joinCalls } from "../tools/join-calls.ts";
import { ceilingFor } from "./ceiling-limit.ts";
import { readStoredCell } from "./cell-store.ts";
import { selectCells } from "./cells.ts";
import { writeDryRunPrompts } from "./dry-run.ts";
import { openFileSpend } from "./file-spend.ts";
import { buildFinals, type Finals } from "./finals.ts";
import { inputsHash } from "./inputs-hash.ts";
import { writeJsonAtomic } from "./json-file.ts";
import { type LiveCell, runLiveCells, usd } from "./live-run.ts";
import { decideResume } from "./resume.ts";
import type { InjectedDraft } from "./run-cell.ts";
import type { CellStore, RunDeps, RunOptions } from "./types.ts";

interface RunSummary {
  mode: "dry" | "finals" | "live";
  selected: number;
  cellsRun: number;
  stoppedEarly: string | null;
  finals: Finals | null;
}

async function readSelection(cells: readonly Cell[], outDir: string, store?: CellStore) {
  if (!store) return (cell: Cell) => readStoredCell(outDir, cell);
  const records = new Map(
    await joinCalls(cells.map(async (cell) => [cell, await store.readCell(cell)] as const)),
  );
  return (cell: Cell) => records.get(cell) ?? null;
}

function loadInjectedDrafts(
  options: RunOptions,
  cells: readonly Cell[],
): Map<string, InjectedDraft> {
  const drafts = new Map<string, InjectedDraft>();
  for (const [id, path] of options.injectDrafts) {
    if (!cells.some((cell) => cell.id === id)) {
      throw new Error(`runPipeline: --inject-draft id "${id}" is not a selected cell`);
    }
    if (!existsSync(path)) throw new Error(`runPipeline: --inject-draft file not found: ${path}`);
    drafts.set(id, { path, text: readFileSync(path, "utf8").trim() });
  }
  return drafts;
}

async function planTodo(
  course: Course,
  cells: readonly Cell[],
  options: RunOptions,
  deps: RunDeps,
) {
  const readCell = await readSelection(cells, options.outDir, deps.cellStore);
  const todo: LiveCell[] = [];
  for (const cell of cells) {
    const prompt = deps.buildPrompt(course, cell);
    const hash = inputsHash(course, cell, prompt);
    const decision = decideResume(readCell(cell), hash, options);
    if (decision.run) todo.push({ cell, prompt, inputsHash: hash });
    else deps.log(`  skip  ${cell.kind} ${cell.id} (${decision.reason})`);
  }
  return todo;
}

async function writeFinals(
  course: Course,
  cells: readonly Cell[],
  deps: RunDeps,
  outDir: string,
  extra: Record<string, unknown>,
): Promise<Finals> {
  const readCell = await readSelection(cells, outDir, deps.cellStore);
  const finals = buildFinals(course, cells, readCell, deps.isSuggestion, extra);
  if (deps.cellStore?.writeFinals) await deps.cellStore.writeFinals(finals);
  else writeJsonAtomic(join(outDir, "finals.json"), finals);
  return finals;
}

async function finishStoreRun(
  store: CellStore | undefined,
  course: Course,
  options: RunOptions,
  startedAt: string,
  live: { readonly finished: number; readonly stoppedEarly: string | null },
  runUsd: number,
  totals: Record<string, unknown>,
): Promise<void> {
  const courseSha256 = existsSync(options.coursePath)
    ? createHash("sha256").update(readFileSync(options.coursePath)).digest("hex")
    : createHash("sha256").update(JSON.stringify(course.file)).digest("hex");
  const meta = {
    startedAt,
    finishedAt: new Date().toISOString(),
    course: options.coursePath,
    courseSha256,
    only: options.only,
    concurrency: options.concurrency,
    ...totals,
    stoppedEarly: live.stoppedEarly,
  };
  if (store?.writeRunMeta) await store.writeRunMeta(meta);
  else writeJsonAtomic(join(options.outDir, "run-meta.json"), meta);
  if (store?.finishRun) {
    await store.finishRun({
      cellsRun: live.finished,
      runUsd,
      stoppedEarly: live.stoppedEarly,
    });
  }
}

export async function runPipeline(options: RunOptions, deps: RunDeps): Promise<RunSummary> {
  const course = await deps.loadCourse(options.coursePath);
  for (const warning of course.warnings) deps.log(`  course warning: ${warning}`);
  const cells = selectCells(course, deps.listCells(course), options.only);
  const injected = loadInjectedDrafts(options, cells);
  mkdirSync(options.outDir, { recursive: true });

  if (options.finalsOnly) {
    const finals = await writeFinals(course, cells, deps, options.outDir, {});
    const t = finals.totals;
    deps.log(`Rebuilt finals.json for ${t.done} of ${t.cells} cells (${t.converged} converged).`);
    return { mode: "finals", selected: cells.length, cellsRun: 0, stoppedEarly: null, finals };
  }

  const intros = cells.filter((cell) => cell.kind === "lesson").length;
  const mode = options.live ? (deps.execution ?? "executing") : "PREVIEW (model access disabled)";
  deps.log(`script runner: ${mode}`);
  deps.log(`  ${course.file.courseName} (${course.file.courseCode})`);
  deps.log(`  Input ${options.coursePath} → output ${options.outDir}`);
  deps.log(`  Course totals · ${course.lessonById.size} lessons, ${course.order.length} topics`);
  deps.log(
    `  Selected ${cells.length} cells · ${intros} introductions, ${cells.length - intros} topics`,
  );

  if (!options.live) {
    const dry = writeDryRunPrompts(course, cells, deps.buildPrompt, options.outDir);
    const size = (bytes: number) => `${Math.round(bytes / 1024)} KiB`;
    deps.log(
      `Wrote ${dry.files.length} prompts to ${dry.dir} (${size(dry.totalBytes)} combined, ${size(dry.largestBytes)} maximum).`,
    );
    deps.log("Use --live to authorize paid requests.");
    return { mode: "dry", selected: cells.length, cellsRun: 0, stoppedEarly: null, finals: null };
  }

  const todo = await planTodo(course, cells, options, deps);
  const cap =
    options.estimateUsd !== null
      ? `, stopping new work at ${usd(ceilingFor(options.estimateUsd))}`
      : "";
  deps.log(`  ${todo.length} cell(s) to run at concurrency ${options.concurrency}${cap}`);
  if (todo.length > 0 && deps.preflight) await deps.preflight();

  const startedAt = new Date().toISOString();
  const wallStart = Date.now();
  const spendStart = deps.spend.usd;
  const journal = openCostJournal(options.outDir);
  const unpricedStart = deps.spend.unpricedCalls;
  const unsubscribe = deps.spend.onChange((_usd, event) => journal.append(event));
  const ledger = openFileSpend(options, deps.spend);
  const live = await runLiveCells(course, todo, injected, options, deps).finally(() => {
    unsubscribe();
    ledger.close();
  });
  const wallSeconds = Math.round((Date.now() - wallStart) / 1000);
  const runUsd = deps.spend.usd - spendStart;
  const unpricedCalls = deps.spend.unpricedCalls - unpricedStart;
  const cumulative = journal.finish();
  const finals = await writeFinals(course, cells, deps, options.outDir, {
    thisRun: {
      cellsRun: live.finished,
      costUsd: Number(runUsd.toFixed(4)),
      unpricedCalls,
      wallSeconds,
      concurrency: options.concurrency,
    },
  });
  await finishStoreRun(deps.cellStore, course, options, startedAt, live, runUsd, {
    ...cumulative,
    estimateUsd: ledger.estimateUsd,
  });
  const t = finals.totals;
  deps.log(`Completed ${live.finished} cells in ${wallSeconds}s. Priced usage ${usd(runUsd)}.`);
  if (unpricedCalls) deps.log(`  Calls without pricing data · ${unpricedCalls}`);
  if (live.stoppedEarly) deps.log(`  Stopped early · ${live.stoppedEarly}`);
  deps.log(
    `finals.json · ${t.done} of ${t.cells} processed · ${t.converged} converged · ${t.escalated} held for review · ${t.errored} errors · ${t.missing} pending`,
  );
  for (const cell of finals.cells) {
    if (!cell.converged) deps.log(`  HELD OUT ${cell.kind} ${cell.id}: ${cell.escalation}`);
  }
  return {
    mode: "live",
    selected: cells.length,
    cellsRun: live.finished,
    stoppedEarly: live.stoppedEarly,
    finals,
  };
}
