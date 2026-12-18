import type { Cell, Course } from "../course/types.ts";
import { costOfFailure } from "./cell-error.ts";
import { inputsHash, promptSha256 } from "./inputs-hash.ts";
import {
  type CellMeta,
  type CellProcessor,
  type CellRecord,
  emptyLedger,
  type PreparePrompt,
  type PromptPair,
  type StoredCell,
} from "./types.ts";

export interface InjectedDraft {
  path: string;
  text: string;
}

export interface RunOneCellArgs {
  cell: Cell;
  meta: CellMeta;
  prompt: PromptPair;
  preparation?: { course: Course; run: PreparePrompt };
  inputsHash: string;
  injected: InjectedDraft | null;
  processCell: CellProcessor;
  signal: AbortSignal;
  abortGraceMs?: number;
}

const failedRecord = (): CellRecord => ({
  model: "",
  judgeModels: [],
  madeBy: null,
  checkedBy: null,
  checkerModel: null,
  cap: 0,
  history: [],
  final: null,
  escalation: null,
  cost: emptyLedger(),
});

function abortPromise(signal: AbortSignal): Promise<never> {
  const promise = new Promise<never>((_resolve, reject) => {
    const fail = () => reject(signal.reason ?? new Error("runOneCell: cell aborted"));
    if (signal.aborted) fail();
    else signal.addEventListener("abort", fail, { once: true });
  });
  promise.catch(() => undefined);
  return promise;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const ABORT_GRACE_MS = 2000;

function settledFailure(work: Promise<CellRecord>, graceMs: number): Promise<unknown> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), graceMs);
    work.then(
      () => resolve(null),
      (failure: unknown) => resolve(failure),
    );
    work.finally(() => clearTimeout(timer)).catch(() => undefined);
  });
}

export async function runOneCell(args: RunOneCellArgs): Promise<StoredCell> {
  const started = Date.now();
  const startedAt = new Date(started).toISOString();
  let record: CellRecord;
  let error: string | null = null;
  let prompt = args.prompt;
  const preparation = args.preparation;
  const prepare: PreparePrompt = async (llm, model) => {
    if (!preparation) throw new Error("No prompt preparation supplied");
    prompt = await preparation.run(llm, model);
    return prompt;
  };
  const work = args.processCell(args.cell, args.signal, {
    prompt: args.prompt,
    ...(preparation && { prepare }),
    injectedDraft: args.injected?.text ?? null,
  });
  work.catch(() => undefined);
  try {
    record = await Promise.race([work, abortPromise(args.signal)]);
  } catch (caught) {
    error = messageOf(caught);
    const cost =
      costOfFailure(caught) ??
      costOfFailure(await settledFailure(work, args.abortGraceMs ?? ABORT_GRACE_MS)) ??
      emptyLedger();
    record = { ...failedRecord(), cost, escalation: `error: ${error.slice(0, 300)}` };
  }
  const finished = Date.now();
  return {
    ...args.meta,
    ...record,
    inputsHash: preparation ? inputsHash(preparation.course, args.cell, prompt) : args.inputsHash,
    promptSha256: promptSha256(prompt),
    prompt,
    startedAt,
    finishedAt: new Date(finished).toISOString(),
    ms: finished - started,
    error,
    ...(args.injected ? { injectedDraft: args.injected.path } : {}),
  };
}
