import type { Cell, Course } from "../course/types.ts";
import { writeStoredCell } from "./cell-store.ts";
import { cellMeta } from "./cells.ts";
import { inputsHash, sha256 } from "./inputs-hash.ts";
import { runPool } from "./pool.ts";
import { type InjectedDraft, runOneCell } from "./run-cell.ts";
import type { PromptPair, RunDeps, RunOptions, StoredCell } from "./types.ts";
import { emptyLedger } from "./types.ts";

export interface LiveCell {
  cell: Cell;
  prompt: PromptPair;
  inputsHash: string;
}

interface LiveRunResult {
  finished: number;
  stoppedEarly: string | null;
}

const MAX_CONSECUTIVE_ERRORS = 3;

export const usd = (value: number): string => `$${value.toFixed(value < 10 ? 3 : 2)}`;

function cellLogLine(
  record: StoredCell,
  index: number,
  total: number,
  runUsd: number,
  isAdvisory: RunDeps["isSuggestion"],
): string {
  const final = record.final;
  const fails = (final?.gates ?? []).filter((g) => !g.pass);
  const blocking = fails.filter((g) => !isAdvisory(g.gate, record.kind)).map((g) => g.gate);
  const advisory = fails.filter((g) => isAdvisory(g.gate, record.kind)).map((g) => g.gate);
  const status = record.error ? "ERROR" : final?.converged ? "PASS " : "HELD ";
  const parts = [
    `[${index}/${total}] ${status} ${record.kind} ${record.id}`,
    ` rounds=${final?.rounds ?? 0} regens=${final?.regens ?? 0} ${final?.wordCount ?? 0}w`,
    ` ${usd(record.cost.usd)} ${Math.round(record.ms / 1000)}s`,
    blocking.length ? `  blocking: ${blocking.join(", ")}` : "",
    advisory.length ? `  [advisory: ${advisory.join(", ")}]` : "",
    record.error ? `  ${record.error.slice(0, 160)}` : "",
    `  | total ${usd(runUsd)}`,
  ];
  return parts.join("");
}

function promptFor(
  course: Course,
  item: LiveCell,
  approved: ReadonlyMap<string, string>,
  deps: RunDeps,
) {
  const context = deps.contextualPrompt?.(course, item.cell, approved) ?? item.prompt;
  if (typeof context === "function")
    return {
      prompt: item.prompt,
      inputsHash: item.inputsHash,
      preparation: { course, run: context },
    };
  return {
    prompt: context,
    inputsHash: context === item.prompt ? item.inputsHash : inputsHash(course, item.cell, context),
  };
}

export async function runLiveCells(
  course: Course,
  todo: readonly LiveCell[],
  injected: ReadonlyMap<string, InjectedDraft>,
  options: RunOptions,
  deps: RunDeps,
): Promise<LiveRunResult> {
  const approved = new Map<string, string>();
  let stop: string | null = null;
  let finished = 0;
  let consecutiveErrors = 0;
  await runPool(
    todo,
    options.concurrency,
    async (item) => {
      const held = deps.spend.atCeiling;
      const record = await runOneCell({
        ...promptFor(course, item, approved, deps),
        cell: item.cell,
        meta: cellMeta(course, item.cell),
        injected: injected.get(item.cell.id) ?? null,
        processCell: held
          ? async () => ({
              status: "heldOut",
              heldOut: {
                reason: "run ceiling",
                detail: "No new work starts after the run reaches three times its estimate.",
              },
              model: "",
              madeBy: null,
              checkedBy: null,
              checkerModel: null,
              judgeModels: [],
              cap: 0,
              history: [],
              final: null,
              escalation: "run ceiling",
              cost: emptyLedger(),
            })
          : deps.processCell,
        signal: new AbortController().signal,
      });
      if (deps.contextualPrompt) rememberScreened(approved, record);
      if (deps.cellStore) await deps.cellStore.writeCell(record);
      writeStoredCell(options.outDir, record);
      finished += 1;
      deps.log(cellLogLine(record, finished, todo.length, deps.spend.usd, deps.isSuggestion));
      consecutiveErrors = record.error ? consecutiveErrors + 1 : 0;
      if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
        stop ??= `${consecutiveErrors} consecutive cell errors (systemic fault; fix and rerun, finished cells are kept)`;
      }
    },
    () => stop !== null,
  );
  return { finished, stoppedEarly: stop };
}

function rememberScreened(approved: Map<string, string>, record: StoredCell) {
  const final = record.final;
  if (final?.converged && final.screenedScriptSha256 === sha256(final.script))
    approved.set(record.id, final.script);
}
